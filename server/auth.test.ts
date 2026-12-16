import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { SEED_RECORDS } from '../src/data/seedData.ts';
import { sanitizeDocId, validateStrictBackupPayload } from '../src/utils/validation.ts';
import { createApiRouter } from './app.ts';
import { extractBearerToken, type VerifiedFirebaseToken } from './auth.ts';
import { createAiRateLimiter } from './rateLimiter.ts';

async function startTestServer(tokens: Record<string, VerifiedFirebaseToken>) {
  const rateLimiter = createAiRateLimiter();
  const app = createApiRouter({
    rateLimiter,
    verifyIdToken: async (token: string) => {
      const user = tokens[token];
      if (!user) {
        throw new Error('Invalid or expired Firebase ID token');
      }
      return user;
    },
  });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    rateLimiter,
    baseUrl,
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

test('extractBearerToken parses Bearer Authorization header cleanly', () => {
  assert.equal(extractBearerToken(undefined), null);
  assert.equal(extractBearerToken('Basic abc'), null);
  assert.equal(extractBearerToken('Bearer   '), null);
  assert.equal(extractBearerToken('Bearer firebase-token-123'), 'firebase-token-123');
});

test('Firebase Bearer auth, CSRF protection, email verification gate, and per-user AI usage isolation', async () => {
  const srv = await startTestServer({
    'token-user-a': {
      uid: 'uid_user_a',
      email: 'minhanh@example.com',
      email_verified: true,
      name: 'Nguyễn Minh Anh',
    },
    'token-user-b': {
      uid: 'uid_user_b',
      email: 'baonam@example.com',
      email_verified: true,
      name: 'Trần Bảo Nam',
    },
    'token-unverified': {
      uid: 'uid_unverified',
      email: 'unverified@example.com',
      email_verified: false,
      name: 'Chưa xác minh',
    },
  });

  try {
    // 1. Public health check responds ok
    const healthRes = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);

    // 2. Unauthenticated request returns 401
    const unauthRes = await fetch(`${srv.baseUrl}/api/gemini/usage`);
    assert.equal(unauthRes.status, 401);

    // 3. Invalid / expired token returns 401 SESSION_EXPIRED
    const badTokenRes = await fetch(`${srv.baseUrl}/api/gemini/usage`, {
      headers: { Authorization: 'Bearer invalid-token' },
    });
    assert.equal(badTokenRes.status, 401);
    const badBody = (await badTokenRes.json()) as { code: string };
    assert.equal(badBody.code, 'SESSION_EXPIRED');

    // 4. Unverified email rejected with 403 EMAIL_NOT_VERIFIED
    const unverifiedRes = await fetch(`${srv.baseUrl}/api/gemini/usage`, {
      headers: { Authorization: 'Bearer token-unverified' },
    });
    assert.equal(unverifiedRes.status, 403);
    const unverBody = (await unverifiedRes.json()) as { code: string };
    assert.equal(unverBody.code, 'EMAIL_NOT_VERIFIED');

    // 5. Mutating POST without X-Requested-With: SEN-Client rejected with 403 CSRF_REQUIRED
    const noCsrfRes = await fetch(`${srv.baseUrl}/api/gemini/check-understanding`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-user-a',
      },
      body: JSON.stringify({ question: 'Q?', expectedIdea: 'E', userAnswer: 'A' }),
    });
    assert.equal(noCsrfRes.status, 403);
    const csrfBody = (await noCsrfRes.json()) as { code: string };
    assert.equal(csrfBody.code, 'CSRF_REQUIRED');

    // 6. Per-user AI usage metrics are isolated between User A and User B
    srv.rateLimiter.logAiUsage({
      userId: 'uid_user_a',
      endpoint: 'analyze',
      model: 'gemini-3.5-flash-lite',
      status: 'success',
      latencyMs: 320,
    });

    const usageARes = await fetch(`${srv.baseUrl}/api/gemini/usage`, {
      headers: { Authorization: 'Bearer token-user-a' },
    });
    assert.equal(usageARes.status, 200);
    const usageA = (await usageARes.json()) as { usedToday: number };
    assert.equal(usageA.usedToday, 1);

    const usageBRes = await fetch(`${srv.baseUrl}/api/gemini/usage`, {
      headers: { Authorization: 'Bearer token-user-b' },
    });
    assert.equal(usageBRes.status, 200);
    const usageB = (await usageBRes.json()) as { usedToday: number };
    assert.equal(usageB.usedToday, 0);
  } finally {
    await srv.close();
  }
});

test('sanitizeDocId and validateStrictBackupPayload support firestore:// attachments and reject corrupt payloads', () => {
  assert.equal(sanitizeDocId('err/123.bad id!', 'err'), 'err_123_bad_id_');
  assert.ok(/^[a-zA-Z0-9_-]+$/.test(sanitizeDocId('   ', 'err')));

  const validBackup = {
    records: [
      {
        ...SEED_RECORDS[0],
        attachments: [
          {
            id: 'att-cloud-1',
            kind: 'question',
            dataUrl: 'firestore://att-cloud-1',
            mimeType: 'image/jpeg',
            fileName: 'question.jpg',
            sizeBytes: 12000,
            createdAt: '2026-12-15T10:00:00.000Z',
          },
        ],
      },
    ],
    methods: [],
    settings: {
      displayName: 'Minh Anh',
      timezone: 'Asia/Ho_Chi_Minh',
      subjects: [{ id: 'subj-1', name: 'Toán học', topics: ['Hàm số'] }],
      preferredDepth: 'detailed',
      thinkingLevel: 'medium',
      preferredModel: 'gemini-3.5-flash-lite',
      reminderTime: '20:00',
      remindersEnabled: true,
      browserNotifications: false,
      dismissedCrossInsights: [],
    },
  };

  const okCheck = validateStrictBackupPayload(validBackup);
  assert.equal(okCheck.valid, true);
  if (okCheck.valid) {
    assert.equal(okCheck.records[0].attachments[0].dataUrl, 'firestore://att-cloud-1');
  }

  const badCheck = validateStrictBackupPayload({
    ...validBackup,
    records: [{ id: 'broken-only' }],
  });
  assert.equal(badCheck.valid, false);
});
