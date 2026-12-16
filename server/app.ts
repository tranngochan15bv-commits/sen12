import crypto from 'node:crypto';
import express, { type Express } from 'express';
import { DEFAULT_SETTINGS, SEED_METHODS, SEED_RECORDS } from '../src/data/seedData.ts';
import type {
  ErrorRecord,
  GeminiModelId,
  MethodLibraryItem,
  UserSettings,
} from '../src/types/sen.ts';
import { validateBackupPayload } from '../src/utils/notebookLogic.ts';
import {
  buildDefaultUserSettings,
  clearSessionCookie,
  computeSessionExpiry,
  createRequireAuth,
  createRequireCsrfHeader,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  setSessionCookie,
  validateLoginInput,
  validateRegistrationInput,
  verifyPassword,
  type AuthenticatedRequest,
} from './auth.ts';
import { DAILY_AI_LIMIT, MINUTE_AI_LIMIT, type SenDatabase } from './db.ts';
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

export function createApiRouter(db: SenDatabase): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));

  const requireCsrf = createRequireCsrfHeader();
  const requireAuth = createRequireAuth(db);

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
  // AUTHENTICATION ROUTES
  // ==========================================

  app.post('/api/auth/register', (req, res) => {
    try {
      const validation = validateRegistrationInput(req.body || {});
      if (!validation.valid) {
        res.status(400).json({ error: validation.error, code: 'VALIDATION_ERROR' });
        return;
      }

      const existing = db.findUserByEmail(validation.email);
      if (existing) {
        res.status(409).json({
          error: 'Email này đã được đăng ký. Vui lòng đăng nhập hoặc sử dụng email khác.',
          code: 'EMAIL_EXISTS',
        });
        return;
      }

      const userId = `usr_${crypto.randomUUID()}`;
      const passwordHash = hashPassword(validation.password);
      const settings = buildDefaultUserSettings(DEFAULT_SETTINGS, validation.fullName);

      const user = db.createUser({
        id: userId,
        email: validation.email,
        fullName: validation.fullName,
        passwordHash,
        settings,
      });

      const rememberMe = req.body?.rememberMe !== false;
      const rawToken = generateSessionToken();
      const tokenHash = hashSessionToken(rawToken);
      db.createSession({
        tokenHash,
        userId: user.id,
        rememberMe,
        expiresAt: computeSessionExpiry(rememberMe),
      });

      setSessionCookie(req, res, rawToken, rememberMe);
      res.status(201).json({ user, settings });
    } catch (err) {
      console.error('Register error:', err);
      res.status(500).json({ error: 'Không thể tạo tài khoản lúc này. Vui lòng thử lại.' });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    try {
      const validation = validateLoginInput(req.body || {});
      if (!validation.valid) {
        res.status(400).json({ error: validation.error, code: 'VALIDATION_ERROR' });
        return;
      }

      const userRow = db.findUserByEmail(validation.email);
      if (!userRow || !verifyPassword(validation.password, userRow.password_hash)) {
        res.status(401).json({
          error: 'Email hoặc mật khẩu không chính xác.',
          code: 'INVALID_CREDENTIALS',
        });
        return;
      }

      db.deleteExpiredSessions();
      const rememberMe = Boolean(req.body?.rememberMe);
      const rawToken = generateSessionToken();
      const tokenHash = hashSessionToken(rawToken);
      db.createSession({
        tokenHash,
        userId: userRow.id,
        rememberMe,
        expiresAt: computeSessionExpiry(rememberMe),
      });

      setSessionCookie(req, res, rawToken, rememberMe);
      const settings = JSON.parse(userRow.settings_json) as UserSettings;
      res.json({
        user: {
          id: userRow.id,
          email: userRow.email,
          fullName: userRow.full_name,
          createdAt: userRow.created_at,
        },
        settings,
      });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Không thể đăng nhập lúc này. Vui lòng thử lại.' });
    }
  });

  app.post('/api/auth/logout', (req: AuthenticatedRequest, res) => {
    try {
      const cookies = req.headers.cookie || '';
      const match = /(?:^|;\s*)sen_session=([^;]+)/.exec(cookies);
      if (match?.[1]) {
        const rawToken = decodeURIComponent(match[1]);
        db.deleteSessionByHash(hashSessionToken(rawToken));
      }
      clearSessionCookie(req, res);
      res.json({ ok: true });
    } catch {
      clearSessionCookie(req, res);
      res.json({ ok: true });
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const settings = db.getUserSettings(user.id) || buildDefaultUserSettings(DEFAULT_SETTINGS, user.fullName);
    res.json({ user, settings });
  });

  app.patch('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const fullName =
      typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : user.fullName;
    if (fullName.length < 2 || fullName.length > 80) {
      res.status(400).json({ error: 'Họ tên phải từ 2 đến 80 ký tự.' });
      return;
    }

    const currentSettings =
      db.getUserSettings(user.id) || buildDefaultUserSettings(DEFAULT_SETTINGS, user.fullName);
    const nextSettings: UserSettings = {
      ...currentSettings,
      ...(req.body?.settings && typeof req.body.settings === 'object' ? req.body.settings : {}),
      displayName:
        typeof req.body?.settings?.displayName === 'string' && req.body.settings.displayName.trim()
          ? req.body.settings.displayName.trim()
          : fullName,
    };

    const updatedUser = db.updateUserProfileAndSettings({
      userId: user.id,
      fullName,
      settings: nextSettings,
    });

    res.json({ user: updatedUser, settings: nextSettings });
  });

  // ==========================================
  // PROTECTED PRIVATE NOTEBOOK ROUTES
  // ==========================================

  app.get('/api/notebook', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const records = db.listRecordsByUser(userId);
    const methods = db.listMethodsByUser(userId);
    const settings =
      db.getUserSettings(userId) || buildDefaultUserSettings(DEFAULT_SETTINGS, req.authUser!.fullName);
    res.json({ records, methods, settings });
  });

  app.post('/api/notebook/records', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const record = req.body as ErrorRecord;
    if (!record || typeof record.id !== 'string' || !record.id.trim()) {
      res.status(400).json({ error: 'Dữ liệu bản ghi lỗi sai không hợp lệ.' });
      return;
    }
    const saved = db.upsertRecordForUser(userId, record);
    res.status(201).json({ record: saved });
  });

  app.put('/api/notebook/records/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const recordId = String(req.params.id || '');
    const record = req.body as ErrorRecord;
    if (!record || record.id !== recordId) {
      res.status(400).json({ error: 'Mã bản ghi cập nhật không khớp.' });
      return;
    }
    const saved = db.upsertRecordForUser(userId, record);
    res.json({ record: saved });
  });

  app.delete('/api/notebook/records/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const recordId = String(req.params.id || '');
    const deleted = db.deleteRecordForUser(userId, recordId);
    if (!deleted) {
      res.status(404).json({ error: 'Không tìm thấy bản ghi trong sổ tay của bạn.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/notebook/methods', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const method = req.body as MethodLibraryItem;
    if (!method || typeof method.id !== 'string' || !method.title) {
      res.status(400).json({ error: 'Dữ liệu phương pháp giải không hợp lệ.' });
      return;
    }
    const saved = db.upsertMethodForUser(userId, method);
    res.status(201).json({ method: saved });
  });

  app.put('/api/notebook/settings', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const incoming = req.body as UserSettings;
    if (!incoming || typeof incoming.displayName !== 'string' || !Array.isArray(incoming.subjects)) {
      res.status(400).json({ error: 'Cấu hình cài đặt không hợp lệ.' });
      return;
    }
    const updatedUser = db.updateUserProfileAndSettings({
      userId,
      fullName: incoming.displayName.trim() || req.authUser!.fullName,
      settings: incoming,
    });
    res.json({ user: updatedUser, settings: incoming });
  });

  app.post('/api/notebook/import', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const check = validateBackupPayload(req.body);
    if (!check.valid) {
      res.status(400).json({ error: check.error || 'Dữ liệu sao lưu không hợp lệ.' });
      return;
    }
    const payload = req.body as {
      records: ErrorRecord[];
      methods: MethodLibraryItem[];
      settings: UserSettings;
    };
    db.replaceAllNotebookDataForUser({
      userId,
      records: payload.records,
      methods: payload.methods,
      settings: payload.settings,
    });
    res.json({
      records: db.listRecordsByUser(userId),
      methods: db.listMethodsByUser(userId),
      settings: db.getUserSettings(userId),
    });
  });

  app.post('/api/notebook/seed-demo', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const currentSettings =
      db.getUserSettings(userId) || buildDefaultUserSettings(DEFAULT_SETTINGS, req.authUser!.fullName);
    db.replaceAllNotebookDataForUser({
      userId,
      records: SEED_RECORDS,
      methods: SEED_METHODS,
      settings: currentSettings,
    });
    res.json({
      records: db.listRecordsByUser(userId),
      methods: db.listMethodsByUser(userId),
      settings: currentSettings,
    });
  });

  app.delete('/api/notebook/all', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const resetSettings = buildDefaultUserSettings(DEFAULT_SETTINGS, req.authUser!.fullName);
    db.clearAllNotebookDataForUser(userId, resetSettings);
    res.json({ records: [], methods: [], settings: resetSettings });
  });

  // ==========================================
  // PROTECTED GEMINI AI ROUTES & USAGE TRACKING
  // ==========================================

  function checkRateLimitOrReject(
    userId: string,
    endpoint: string,
    model: GeminiModelId,
    res: express.Response
  ): boolean {
    const stats = db.getAiUsageStatsForUser(userId, model);
    if (stats.usedLastMinute >= MINUTE_AI_LIMIT) {
      db.logAiUsage({
        userId,
        endpoint,
        model,
        status: 'rate_limited',
        latencyMs: 0,
        errorCode: 'MINUTE_RATE_LIMIT',
      });
      res.status(429).json({
        error: `Bạn đã gửi ${MINUTE_AI_LIMIT} yêu cầu Gemini AI trong 1 phút. Vui lòng đợi ít giây để tránh chạm ngưỡng Free Tier.`,
        code: 'USER_RATE_LIMIT',
        usage: stats,
      });
      return false;
    }
    if (stats.usedToday >= DAILY_AI_LIMIT) {
      db.logAiUsage({
        userId,
        endpoint,
        model,
        status: 'rate_limited',
        latencyMs: 0,
        errorCode: 'DAILY_RATE_LIMIT',
      });
      res.status(429).json({
        error: `Bạn đã dùng hết ${DAILY_AI_LIMIT} lượt Gemini AI trong 24 giờ qua. Bạn vẫn có thể thêm lỗi sai và tự ôn tập bình thường.`,
        code: 'USER_RATE_LIMIT',
        usage: stats,
      });
      return false;
    }
    return true;
  }

  app.get('/api/gemini/usage', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const settings = db.getUserSettings(userId);
    const primaryModel = resolveModel(settings?.preferredModel);
    res.json(db.getAiUsageStatsForUser(userId, primaryModel));
  });

  app.post('/api/gemini/suggest-metadata', requireAuth, async (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const settings = db.getUserSettings(userId);
    const preferredModel = resolveModel(req.body?.preferredModel || settings?.preferredModel);
    const { promptText, learnerAttemptText, availableSubjects, images } = req.body || {};

    if (!promptText && (!Array.isArray(images) || images.length === 0)) {
      res.status(400).json({ error: 'Cần nhập nội dung đề bài hoặc tải ảnh đề bài lên trước khi gợi ý.' });
      return;
    }

    if (!checkRateLimitOrReject(userId, 'suggest-metadata', preferredModel, res)) {
      return;
    }

    const started = Date.now();
    try {
      const { result, meta } = await suggestMetadataWithGemini({
        promptText: String(promptText || ''),
        learnerAttemptText: learnerAttemptText ? String(learnerAttemptText) : '',
        availableSubjects: Array.isArray(availableSubjects) ? availableSubjects.map(String) : ['Toán học'],
        images: Array.isArray(images) ? images : [],
        preferredModel,
      });
      db.logAiUsage({
        userId,
        endpoint: 'suggest-metadata',
        model: meta.usedModel,
        status: 'success',
        latencyMs: meta.latencyMs,
      });
      res.json(result);
    } catch (err) {
      const mapped = mapGeminiError(err);
      db.logAiUsage({
        userId,
        endpoint: 'suggest-metadata',
        model: preferredModel,
        status: 'error',
        latencyMs: Date.now() - started,
        errorCode: mapped.code,
      });
      res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
    }
  });

  app.post('/api/gemini/analyze', requireAuth, async (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const settings = db.getUserSettings(userId);
    const body = req.body || {};
    const preferredModel = resolveModel(body.preferredModel || settings?.preferredModel);

    if (!body.promptText && (!Array.isArray(body.images) || body.images.length === 0)) {
      res.status(400).json({ error: 'Thiếu nội dung đề bài hoặc ảnh đề bài để phân tích.' });
      return;
    }

    // Avoid unnecessary duplicate API call if saved analysis already exists and force is explicitly false
    const recordId = typeof body.recordId === 'string' ? body.recordId : undefined;
    if (recordId && body.force === false) {
      const existingRecord = db.getRecordByUser(userId, recordId);
      if (existingRecord?.analysis) {
        res.json(existingRecord.analysis);
        return;
      }
    }

    if (!checkRateLimitOrReject(userId, 'analyze', preferredModel, res)) {
      return;
    }

    const started = Date.now();
    try {
      const { result, meta } = await analyzeMistakeWithGemini({
        title: String(body.title || 'Lỗi sai chưa đặt tên'),
        subject: String(body.subject || 'Toán học'),
        topic: String(body.topic || ''),
        promptText: String(body.promptText || ''),
        ocrText: body.ocrText ? String(body.ocrText) : '',
        learnerAttemptText: String(body.learnerAttemptText || ''),
        teacherCorrectionText: body.teacherCorrectionText ? String(body.teacherCorrectionText) : '',
        learnerReflection: body.learnerReflection ? String(body.learnerReflection) : '',
        depth: body.depth === 'quick' || body.depth === 'deep' ? body.depth : 'detailed',
        thinkingLevel:
          body.thinkingLevel === 'low' || body.thinkingLevel === 'high' ? body.thinkingLevel : 'medium',
        preferredModel,
        images: Array.isArray(body.images) ? body.images : [],
      });

      db.logAiUsage({
        userId,
        endpoint: 'analyze',
        model: meta.usedModel,
        status: 'success',
        latencyMs: meta.latencyMs,
      });

      // Persist analysis directly to the authenticated user's record if recordId exists
      if (recordId) {
        const existingRecord = db.getRecordByUser(userId, recordId);
        if (existingRecord) {
          const typedAnalysis = result as unknown as ErrorRecord['analysis'];
          const updatedRecord: ErrorRecord = {
            ...existingRecord,
            subject: typedAnalysis?.subject || existingRecord.subject,
            topic: typedAnalysis?.topic || existingRecord.topic,
            errorCategory: typedAnalysis?.errorDiagnosis?.category || existingRecord.errorCategory,
            rootCause: typedAnalysis?.errorDiagnosis?.rootCause || existingRecord.rootCause,
            firstIncorrectStepSummary:
              typedAnalysis?.firstIncorrectStep?.issue || existingRecord.firstIncorrectStepSummary,
            status: existingRecord.status === 'new' ? 'learning' : existingRecord.status,
            hasReadExplanation: true,
            analysis: typedAnalysis,
            updatedAt: new Date().toISOString(),
          };
          db.upsertRecordForUser(userId, updatedRecord);
        }
      }

      res.json(result);
    } catch (err) {
      const mapped = mapGeminiError(err);
      db.logAiUsage({
        userId,
        endpoint: 'analyze',
        model: preferredModel,
        status: 'error',
        latencyMs: Date.now() - started,
        errorCode: mapped.code,
      });
      res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
    }
  });

  app.post('/api/gemini/mark-attempt', requireAuth, async (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const settings = db.getUserSettings(userId);
    const body = req.body || {};
    const preferredModel = resolveModel(body.preferredModel || settings?.preferredModel);

    if (!body.questionPrompt) {
      res.status(400).json({ error: 'Thiếu nội dung đề bài để chấm.' });
      return;
    }
    if (!body.submittedText && (!Array.isArray(body.images) || body.images.length === 0)) {
      res.status(400).json({ error: 'Vui lòng nhập lời giải hoặc tải ảnh bài làm mới lên để chấm.' });
      return;
    }

    if (!checkRateLimitOrReject(userId, 'mark-attempt', preferredModel, res)) {
      return;
    }

    const started = Date.now();
    try {
      const { result, meta } = await markAttemptWithGemini({
        questionPrompt: String(body.questionPrompt),
        expectedAnswerKey: body.expectedAnswerKey ? String(body.expectedAnswerKey) : undefined,
        rubric: Array.isArray(body.rubric) ? body.rubric.map(String) : undefined,
        originalErrorSummary: body.originalErrorSummary ? String(body.originalErrorSummary) : undefined,
        submittedText: String(body.submittedText || ''),
        images: Array.isArray(body.images) ? body.images : [],
        preferredModel,
      });
      db.logAiUsage({
        userId,
        endpoint: 'mark-attempt',
        model: meta.usedModel,
        status: 'success',
        latencyMs: meta.latencyMs,
      });
      res.json(result);
    } catch (err) {
      const mapped = mapGeminiError(err);
      db.logAiUsage({
        userId,
        endpoint: 'mark-attempt',
        model: preferredModel,
        status: 'error',
        latencyMs: Date.now() - started,
        errorCode: mapped.code,
      });
      res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
    }
  });

  app.post('/api/gemini/check-understanding', requireAuth, async (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const settings = db.getUserSettings(userId);
    const body = req.body || {};
    const preferredModel = resolveModel(body.preferredModel || settings?.preferredModel);

    if (!body.question || !body.userAnswer) {
      res.status(400).json({ error: 'Vui lòng nhập câu trả lời trước khi kiểm tra.' });
      return;
    }

    if (!checkRateLimitOrReject(userId, 'check-understanding', preferredModel, res)) {
      return;
    }

    const started = Date.now();
    try {
      const { result, meta } = await checkUnderstandingWithGemini({
        question: String(body.question),
        expectedIdea: String(body.expectedIdea || ''),
        userAnswer: String(body.userAnswer),
        preferredModel,
      });
      db.logAiUsage({
        userId,
        endpoint: 'check-understanding',
        model: meta.usedModel,
        status: 'success',
        latencyMs: meta.latencyMs,
      });
      res.json(result);
    } catch (err) {
      const mapped = mapGeminiError(err);
      db.logAiUsage({
        userId,
        endpoint: 'check-understanding',
        model: preferredModel,
        status: 'error',
        latencyMs: Date.now() - started,
        errorCode: mapped.code,
      });
      res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
    }
  });

  return app;
}
