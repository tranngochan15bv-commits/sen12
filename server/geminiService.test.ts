import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApiRouter } from './app.ts';
import type { VerifiedFirebaseToken } from './auth.ts';
import {
  getGeminiClient,
  mapGeminiError,
  PRIMARY_FREE_MODEL,
  runWithModelFallback,
  withTimeout,
} from './geminiService.ts';
import {
  createAiRateLimiter,
  GLOBAL_MINUTE_AI_LIMIT,
  MINUTE_AI_LIMIT,
} from './rateLimiter.ts';

function createMockTestServer(tokens: Record<string, VerifiedFirebaseToken>) {
  const rateLimiter = createAiRateLimiter();
  const app = createApiRouter({
    rateLimiter,
    verifyIdToken: async (token: string) => {
      const user = tokens[token];
      if (!user) throw new Error('Unauthorized');
      return user;
    },
  });
  const server = http.createServer(app);
  return { server, rateLimiter };
}

test('defaults to Gemini Free Tier gemini-3.5-flash-lite and falls back from overloaded gemini-4-hydrogen', async () => {
  assert.equal(PRIMARY_FREE_MODEL, 'gemini-3.5-flash-lite');

  const calledModels: string[] = [];
  const res = await runWithModelFallback({
    preferredModel: 'gemini-4-hydrogen',
    timeoutMs: 1000,
    runner: async (model) => {
      calledModels.push(model);
      if (model === 'gemini-4-hydrogen') {
        const err = new Error('503 UNAVAILABLE high demand') as Error & { status?: number };
        err.status = 503;
        throw err;
      }
      return { ok: true };
    },
  });

  assert.deepEqual(calledModels, ['gemini-4-hydrogen', 'gemini-3.5-flash-lite']);
  assert.equal(res.usedModel, 'gemini-3.5-flash-lite');
  assert.deepEqual(res.data, { ok: true });
});

test('maps invalid API key, quota 429, network, and timeout errors clearly', async () => {
  assert.throws(() => getGeminiClient('MY_GEMINI_API_KEY'), /GEMINI_API_KEY/);

  const invalidKeyErr = mapGeminiError({
    status: 400,
    message: 'API_KEY_INVALID: API key not valid. Please pass a valid API key.',
  });
  assert.equal(invalidKeyErr.status, 403);
  assert.equal(invalidKeyErr.code, 'INVALID_API_KEY');

  const quotaErr = mapGeminiError({
    status: 429,
    message: 'RESOURCE_EXHAUSTED: Quota exceeded for requests.',
  });
  assert.equal(quotaErr.status, 429);
  assert.equal(quotaErr.code, 'QUOTA_EXCEEDED');

  const netErr = mapGeminiError({
    code: 'ENOTFOUND',
    message: 'fetch failed: getaddrinfo ENOTFOUND generativelanguage.googleapis.com',
  });
  assert.equal(netErr.status, 502);
  assert.equal(netErr.code, 'NETWORK_ERROR');

  await assert.rejects(
    withTimeout(new Promise((r) => setTimeout(r, 200)), 15, 'test-timeout'),
    (err: Error) => {
      const mapped = mapGeminiError(err);
      assert.equal(mapped.status, 504);
      assert.equal(mapped.code, 'TIMEOUT');
      return true;
    }
  );
});

test('enforces per-user rate limit and logs AI usage', async () => {
  const { server, rateLimiter } = createMockTestServer({
    'token-quota': {
      uid: 'uid_quota',
      email: 'quota@example.com',
      email_verified: true,
      name: 'Quota Tester',
    },
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    for (let i = 0; i < MINUTE_AI_LIMIT; i += 1) {
      rateLimiter.logAiUsage({
        userId: 'uid_quota',
        endpoint: 'analyze',
        model: PRIMARY_FREE_MODEL,
        status: 'success',
        latencyMs: 500,
      });
    }

    const usageRes = await fetch(`${baseUrl}/api/gemini/usage`, {
      headers: { Authorization: 'Bearer token-quota' },
    });
    assert.equal(usageRes.status, 200);
    const usage = (await usageRes.json()) as { usedLastMinute: number; usedToday: number };
    assert.equal(usage.usedLastMinute, MINUTE_AI_LIMIT);
    assert.equal(usage.usedToday, MINUTE_AI_LIMIT);

    const rateLimitedRes = await fetch(`${baseUrl}/api/gemini/check-understanding`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'SEN-Client',
        Authorization: 'Bearer token-quota',
      },
      body: JSON.stringify({
        question: 'Test?',
        expectedIdea: 'Idea',
        userAnswer: 'Answer',
      }),
    });
    assert.equal(rateLimitedRes.status, 429);
    const rlBody = (await rateLimitedRes.json()) as { code: string };
    assert.equal(rlBody.code, 'USER_RATE_LIMIT');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('atomic pre-call reservation blocks concurrent burst and enforces global minute cap', async () => {
  const { server, rateLimiter } = createMockTestServer({
    'token-burst': {
      uid: 'uid_burst',
      email: 'burst@example.com',
      email_verified: true,
      name: 'Burst Tester',
    },
    'token-fresh': {
      uid: 'uid_fresh',
      email: 'fresh@example.com',
      email_verified: true,
      name: 'Fresh Tester',
    },
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const prevApiKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = '';
  try {
    // Send 20 concurrent AI requests simultaneously before any finishes
    const burst = await Promise.all(
      Array.from({ length: 20 }, () =>
        fetch(`${baseUrl}/api/gemini/check-understanding`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'SEN-Client',
            Authorization: 'Bearer token-burst',
          },
          body: JSON.stringify({
            question: 'Tại sao cần điều kiện x > 0?',
            expectedIdea: 'Vì biểu thức dưới căn và logarit',
            userAnswer: 'Để logarit xác định',
          }),
        })
      )
    );

    const rateLimited = burst.filter((r) => r.status === 429);
    const admitted = burst.filter((r) => r.status !== 429);
    assert.equal(admitted.length, MINUTE_AI_LIMIT);
    assert.equal(rateLimited.length, 20 - MINUTE_AI_LIMIT);

    // Exhaust global minute cap using other user IDs, then verify a fresh user gets GLOBAL_RATE_LIMIT
    for (let u = 0; u < Math.ceil(GLOBAL_MINUTE_AI_LIMIT / MINUTE_AI_LIMIT); u += 1) {
      for (let k = 0; k < MINUTE_AI_LIMIT; k += 1) {
        rateLimiter.reserveAiUsageSlot({
          userId: `uid_other_${u}`,
          endpoint: 'analyze',
          model: PRIMARY_FREE_MODEL,
        });
      }
    }

    const globalBlocked = await fetch(`${baseUrl}/api/gemini/check-understanding`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'SEN-Client',
        Authorization: 'Bearer token-fresh',
      },
      body: JSON.stringify({
        question: 'Q?',
        expectedIdea: 'I',
        userAnswer: 'A',
      }),
    });
    assert.equal(globalBlocked.status, 429);
    const globalBody = (await globalBlocked.json()) as { code: string };
    assert.equal(globalBody.code, 'GLOBAL_RATE_LIMIT');
  } finally {
    process.env.GEMINI_API_KEY = prevApiKey;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('/api/gemini/analyze returns structured Gemini diagnosis with image attachment payload', async () => {
  const { server } = createMockTestServer({
    'token-analyze': {
      uid: 'uid_analyze',
      email: 'analyze@example.com',
      email_verified: true,
      name: 'Analyze Tester',
    },
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const prevApiKey = process.env.GEMINI_API_KEY;
  const originalFetch = globalThis.fetch;
  process.env.GEMINI_API_KEY = 'test-dummy-key-for-mock-fetch';

  const mockAnalysisPayload = {
    schemaVersion: '1.0',
    questionSummary: 'Giải bất phương trình căn thức',
    subject: 'Toán học',
    topic: 'Bất phương trình',
    firstIncorrectStep: {
      stepReference: 'Bước 2',
      learnerWork: 'Bình phương hai vế không xét dấu vế phải',
      issue: 'Vế phải có thể âm nên phép bình phương không tương đương.',
      confidence: 'high',
    },
    errorDiagnosis: {
      category: 'conceptual',
      rootCause: 'Quên điều kiện cùng không âm khi bình phương',
      evidence: ['Bước 2 viết thẳng x-1 > (x-3)^2'],
      hypothesesToConfirm: [],
    },
    prerequisites: ['Điều kiện xác định của căn bậc hai'],
    deepExplanation: {
      intuition: 'Bình phương chỉ bảo toàn chiều bất đẳng thức khi cả hai vế đều không âm.',
      formalExplanation: 'Cần xét hai trường hợp $x - 3 < 0$ và $x - 3 \\ge 0$.',
      whyItWorks: 'Khi $B < 0$ thì $\\sqrt{A} \\ge 0 > B$ luôn đúng với mọi $A \\ge 0$.',
      conditions: ['$A \\ge 0$'],
      counterexamples: ['$-1 < 2$ nhưng $(-1)^2 < 2^2$ sai dấu khi đảo ngược'],
      relatedConcepts: ['Hàm số đồng biến'],
    },
    correctSolution: { steps: [], verification: 'Thay nghiệm kiểm tra lại.' },
    thinkingPath: { questionsToAsk: [], decisionSteps: [], strategySelectionReason: '' },
    methods: [],
    methodComparison: [],
    similarExercises: [],
    understandingChecks: [],
    reviewRecommendation: { initialIntervalDays: 1, reason: 'Ôn lại sớm' },
    uncertainties: [],
    verificationNotes: [],
  };

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.startsWith(baseUrl)) {
      return originalFetch(input, init);
    }
    return new Response(
      JSON.stringify({
        id: 'interaction-mock-analyze',
        status: 'completed',
        steps: [
          {
            type: 'model_output',
            content: [{ type: 'text', text: JSON.stringify(mockAnalysisPayload) }],
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  try {
    const tinyPngBase64 =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

    const analyzeRes = await fetch(`${baseUrl}/api/gemini/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'SEN-Client',
        Authorization: 'Bearer token-analyze',
      },
      body: JSON.stringify({
        title: 'Bất phương trình căn thức',
        subject: 'Toán học',
        topic: 'Bất phương trình',
        promptText: 'Giải $\\sqrt{x-1} > x-3$',
        learnerAttemptText: '$x - 1 > (x-3)^2$',
        images: [{ dataUrl: tinyPngBase64, label: 'Đề bài' }],
      }),
    });

    assert.equal(analyzeRes.status, 200);
    const body = (await analyzeRes.json()) as {
      provider: string;
      firstIncorrectStep: { stepReference: string };
    };
    assert.equal(body.provider, 'gemini');
    assert.equal(body.firstIncorrectStep.stepReference, 'Bước 2');
  } finally {
    globalThis.fetch = originalFetch;
    process.env.GEMINI_API_KEY = prevApiKey;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
