import express, { type Express } from 'express';
import {
  createFirebaseTokenVerifier,
  createRequireCsrfHeader,
  createRequireFirebaseAuth,
  type AuthenticatedRequest,
  type VerifyIdTokenFn,
} from './auth.ts';
import {
  analyzeMistakeWithGemini,
  checkUnderstandingWithGemini,
  isGeminiConfigured,
  mapGeminiError,
  markAttemptWithGemini,
  PRIMARY_FREE_MODEL,
  resolveModel,
  suggestMetadataWithGemini,
} from './geminiService.ts';
import { createAiRateLimiter, type AiRateLimiter } from './rateLimiter.ts';

function sanitizeImagePayloads(
  rawImages: unknown
): Array<{ dataUrl: string; label?: string }> {
  if (!Array.isArray(rawImages)) return [];
  const resolved: Array<{ dataUrl: string; label?: string }> = [];

  for (const item of rawImages.slice(0, 6)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as { dataUrl?: unknown; label?: unknown };
    if (typeof rec.dataUrl !== 'string' || !rec.dataUrl.trim()) continue;
    if (!/^data:image\/[a-zA-Z0-9.+-]+;base64,.+$/.test(rec.dataUrl)) continue;
    if (rec.dataUrl.length > 2_000_000) continue;
    const label = typeof rec.label === 'string' ? rec.label.slice(0, 80) : undefined;
    resolved.push({ dataUrl: rec.dataUrl, label });
  }

  return resolved;
}

export interface CreateApiRouterOptions {
  verifyIdToken?: VerifyIdTokenFn;
  rateLimiter?: AiRateLimiter;
}

export function createApiRouter(options: CreateApiRouterOptions = {}): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));

  const rateLimiter = options.rateLimiter ?? createAiRateLimiter();
  const verifyIdToken = options.verifyIdToken ?? createFirebaseTokenVerifier();
  const requireCsrf = createRequireCsrfHeader();
  const requireAuth = createRequireFirebaseAuth(verifyIdToken);

  // Public health check (never exposes API keys or secrets)
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      aiProvider: 'gemini',
      model: PRIMARY_FREE_MODEL,
      configured: isGeminiConfigured(),
    });
  });

  // Enforce CSRF custom header on all mutating /api/* routes
  app.use('/api', requireCsrf);

  // ==========================================
  // PROTECTED GEMINI AI ROUTES & ATOMIC QUOTA
  // ==========================================

  function attachDisconnectAbort(res: express.Response): AbortController {
    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        controller.abort(new Error('Client disconnected'));
      }
    });
    return controller;
  }

  app.get('/api/gemini/usage', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const primaryModel = resolveModel(
      typeof req.query.model === 'string' ? req.query.model : undefined
    );
    res.json(rateLimiter.getAiUsageStatsForUser(userId, primaryModel));
  });

  app.post('/api/gemini/suggest-metadata', requireAuth, async (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const preferredModel = resolveModel(req.body?.preferredModel);
    const { promptText, learnerAttemptText, availableSubjects, images } = req.body || {};
    const resolvedImages = sanitizeImagePayloads(images);

    if (!promptText && resolvedImages.length === 0) {
      res
        .status(400)
        .json({ error: 'Cần nhập nội dung đề bài hoặc tải ảnh đề bài lên trước khi gợi ý.' });
      return;
    }

    const reservation = rateLimiter.reserveAiUsageSlot({
      userId,
      endpoint: 'suggest-metadata',
      model: preferredModel,
    });
    if (reservation.allowed === false) {
      res.status(429).json({
        error: reservation.message,
        code: reservation.code,
        usage: reservation.usage,
      });
      return;
    }

    const controller = attachDisconnectAbort(res);
    const started = Date.now();
    try {
      const { result, meta } = await suggestMetadataWithGemini(
        {
          promptText: String(promptText || ''),
          learnerAttemptText: learnerAttemptText ? String(learnerAttemptText) : '',
          availableSubjects: Array.isArray(availableSubjects)
            ? availableSubjects.map(String)
            : ['Toán học'],
          images: resolvedImages,
          preferredModel,
        },
        { signal: controller.signal }
      );
      rateLimiter.finalizeAiUsageSlot({
        logId: reservation.logId,
        model: meta.usedModel,
        status: 'success',
        latencyMs: meta.latencyMs,
      });
      if (!res.writableEnded) {
        res.json(result);
      }
    } catch (err) {
      const mapped = mapGeminiError(err);
      rateLimiter.finalizeAiUsageSlot({
        logId: reservation.logId,
        model: preferredModel,
        status: 'error',
        latencyMs: Date.now() - started,
        errorCode: mapped.code,
      });
      if (!res.writableEnded) {
        res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
      }
    }
  });

  app.post('/api/gemini/analyze', requireAuth, async (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const body = req.body || {};
    const preferredModel = resolveModel(body.preferredModel);
    const resolvedImages = sanitizeImagePayloads(body.images);

    if (!body.promptText && resolvedImages.length === 0) {
      res.status(400).json({ error: 'Thiếu nội dung đề bài hoặc ảnh đề bài để phân tích.' });
      return;
    }

    const reservation = rateLimiter.reserveAiUsageSlot({
      userId,
      endpoint: 'analyze',
      model: preferredModel,
    });
    if (reservation.allowed === false) {
      res.status(429).json({
        error: reservation.message,
        code: reservation.code,
        usage: reservation.usage,
      });
      return;
    }

    const controller = attachDisconnectAbort(res);
    const started = Date.now();
    try {
      const { result, meta } = await analyzeMistakeWithGemini(
        {
          title: String(body.title || 'Lỗi sai chưa đặt tên'),
          subject: String(body.subject || 'Toán học'),
          topic: String(body.topic || ''),
          promptText: String(body.promptText || ''),
          ocrText: body.ocrText ? String(body.ocrText) : '',
          learnerAttemptText: String(body.learnerAttemptText || ''),
          teacherCorrectionText: body.teacherCorrectionText
            ? String(body.teacherCorrectionText)
            : '',
          learnerReflection: body.learnerReflection ? String(body.learnerReflection) : '',
          depth: body.depth === 'quick' || body.depth === 'deep' ? body.depth : 'detailed',
          thinkingLevel:
            body.thinkingLevel === 'low' || body.thinkingLevel === 'high'
              ? body.thinkingLevel
              : 'medium',
          preferredModel,
          images: resolvedImages,
        },
        { signal: controller.signal }
      );

      rateLimiter.finalizeAiUsageSlot({
        logId: reservation.logId,
        model: meta.usedModel,
        status: 'success',
        latencyMs: meta.latencyMs,
      });

      if (!res.writableEnded) {
        res.json(result);
      }
    } catch (err) {
      const mapped = mapGeminiError(err);
      rateLimiter.finalizeAiUsageSlot({
        logId: reservation.logId,
        model: preferredModel,
        status: 'error',
        latencyMs: Date.now() - started,
        errorCode: mapped.code,
      });
      if (!res.writableEnded) {
        res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
      }
    }
  });

  app.post('/api/gemini/mark-attempt', requireAuth, async (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const body = req.body || {};
    const preferredModel = resolveModel(body.preferredModel);
    const resolvedImages = sanitizeImagePayloads(body.images);

    if (!body.questionPrompt) {
      res.status(400).json({ error: 'Thiếu nội dung đề bài để chấm.' });
      return;
    }
    if (!body.submittedText && resolvedImages.length === 0) {
      res
        .status(400)
        .json({ error: 'Vui lòng nhập lời giải hoặc tải ảnh bài làm mới lên để chấm.' });
      return;
    }

    const reservation = rateLimiter.reserveAiUsageSlot({
      userId,
      endpoint: 'mark-attempt',
      model: preferredModel,
    });
    if (reservation.allowed === false) {
      res.status(429).json({
        error: reservation.message,
        code: reservation.code,
        usage: reservation.usage,
      });
      return;
    }

    const controller = attachDisconnectAbort(res);
    const started = Date.now();
    try {
      const { result, meta } = await markAttemptWithGemini(
        {
          questionPrompt: String(body.questionPrompt),
          expectedAnswerKey: body.expectedAnswerKey ? String(body.expectedAnswerKey) : undefined,
          rubric: Array.isArray(body.rubric) ? body.rubric.map(String) : undefined,
          originalErrorSummary: body.originalErrorSummary
            ? String(body.originalErrorSummary)
            : undefined,
          submittedText: String(body.submittedText || ''),
          images: resolvedImages,
          preferredModel,
        },
        { signal: controller.signal }
      );
      rateLimiter.finalizeAiUsageSlot({
        logId: reservation.logId,
        model: meta.usedModel,
        status: 'success',
        latencyMs: meta.latencyMs,
      });
      if (!res.writableEnded) {
        res.json(result);
      }
    } catch (err) {
      const mapped = mapGeminiError(err);
      rateLimiter.finalizeAiUsageSlot({
        logId: reservation.logId,
        model: preferredModel,
        status: 'error',
        latencyMs: Date.now() - started,
        errorCode: mapped.code,
      });
      if (!res.writableEnded) {
        res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
      }
    }
  });

  app.post(
    '/api/gemini/check-understanding',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const userId = req.authUser!.id;
      const body = req.body || {};
      const preferredModel = resolveModel(body.preferredModel);

      if (!body.question || !body.userAnswer) {
        res.status(400).json({ error: 'Vui lòng nhập câu trả lời trước khi kiểm tra.' });
        return;
      }

      const reservation = rateLimiter.reserveAiUsageSlot({
        userId,
        endpoint: 'check-understanding',
        model: preferredModel,
      });
      if (reservation.allowed === false) {
        res.status(429).json({
          error: reservation.message,
          code: reservation.code,
          usage: reservation.usage,
        });
        return;
      }

      const controller = attachDisconnectAbort(res);
      const started = Date.now();
      try {
        const { result, meta } = await checkUnderstandingWithGemini(
          {
            question: String(body.question),
            expectedIdea: String(body.expectedIdea || ''),
            userAnswer: String(body.userAnswer),
            preferredModel,
          },
          { signal: controller.signal }
        );
        rateLimiter.finalizeAiUsageSlot({
          logId: reservation.logId,
          model: meta.usedModel,
          status: 'success',
          latencyMs: meta.latencyMs,
        });
        if (!res.writableEnded) {
          res.json(result);
        }
      } catch (err) {
        const mapped = mapGeminiError(err);
        rateLimiter.finalizeAiUsageSlot({
          logId: reservation.logId,
          model: preferredModel,
          status: 'error',
          latencyMs: Date.now() - started,
          errorCode: mapped.code,
        });
        if (!res.writableEnded) {
          res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
        }
      }
    }
  );

  return app;
}
