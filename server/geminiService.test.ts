import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApiRouter } from './app.ts';
import { createDatabase, MINUTE_AI_LIMIT } from './db.ts';
import {
  getGeminiClient,
  mapGeminiError,
  PRIMARY_FREE_MODEL,
  runWithModelFallback,
  withTimeout,
} from './geminiService.ts';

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
  // Missing API key
  assert.throws(() => getGeminiClient('MY_GEMINI_API_KEY'), /GEMINI_API_KEY/);

  // Invalid API key
  const invalidKeyErr = mapGeminiError({
    status: 400,
    message: 'API_KEY_INVALID: API key not valid. Please pass a valid API key.',
  });
  assert.equal(invalidKeyErr.status, 403);
  assert.equal(invalidKeyErr.code, 'INVALID_API_KEY');

  // Quota exceeded
  const quotaErr = mapGeminiError({
    status: 429,
    message: 'RESOURCE_EXHAUSTED: Quota exceeded for requests.',
  });
  assert.equal(quotaErr.status, 429);
  assert.equal(quotaErr.code, 'QUOTA_EXCEEDED');

  // Network error
  const netErr = mapGeminiError({
    code: 'ENOTFOUND',
    message: 'fetch failed: getaddrinfo ENOTFOUND generativelanguage.googleapis.com',
  });
  assert.equal(netErr.status, 502);
  assert.equal(netErr.code, 'NETWORK_ERROR');

  // Timeout rejection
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

test('enforces per-user rate limit and logs AI usage in SQLite', async () => {
  const db = createDatabase(':memory:');
  const app = createApiRouter(db);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'SEN-Client',
      },
      body: JSON.stringify({
        fullName: 'Quota Tester',
        email: 'quota@example.com',
        password: 'Password123',
        confirmPassword: 'Password123',
      }),
    });
    const cookie = (reg.headers.get('set-cookie') || '').split(';')[0];
    const { user } = (await reg.json()) as { user: { id: string } };

    // Simulate reaching per-minute limit for this user
    for (let i = 0; i < MINUTE_AI_LIMIT; i++) {
      db.logAiUsage({
        userId: user.id,
        endpoint: 'analyze',
        model: PRIMARY_FREE_MODEL,
        status: 'success',
        latencyMs: 500,
      });
    }

    const usageRes = await fetch(`${baseUrl}/api/gemini/usage`, {
      headers: { Cookie: cookie },
    });
    assert.equal(usageRes.status, 200);
    const usage = (await usageRes.json()) as { usedLastMinute: number; usedToday: number };
    assert.equal(usage.usedLastMinute, MINUTE_AI_LIMIT);
    assert.equal(usage.usedToday, MINUTE_AI_LIMIT);

    // Next Gemini call must be rejected cleanly with 429 before calling upstream
    const rateLimitedRes = await fetch(`${baseUrl}/api/gemini/check-understanding`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'SEN-Client',
        Cookie: cookie,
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
    db.close();
  }
});
