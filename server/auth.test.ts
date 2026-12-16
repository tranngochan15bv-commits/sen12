import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApiRouter } from './app.ts';
import { hashPassword, hashSessionToken, verifyPassword } from './auth.ts';
import { createDatabase } from './db.ts';
import { SEED_RECORDS } from '../src/data/seedData.ts';

async function startTestServer() {
  const db = createDatabase(':memory:');
  const app = createApiRouter(db);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    db,
    baseUrl,
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
    },
  };
}

function extractCookie(res: Response): string {
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) return '';
  return setCookie.split(';')[0] || '';
}

test('password hashing uses salted scrypt and verifies cleanly', () => {
  const h1 = hashPassword('MatKhau123!');
  const h2 = hashPassword('MatKhau123!');
  assert.notEqual(h1, h2);
  assert.ok(h1.startsWith('scrypt$'));
  assert.equal(verifyPassword('MatKhau123!', h1), true);
  assert.equal(verifyPassword('SaiMatKhau', h1), false);
});

test('auth lifecycle: register, duplicate email, wrong password, logout, expired session, and user isolation', async () => {
  const srv = await startTestServer();
  try {
    // 1. Unauthenticated protected route returns 401
    const unauthNotebook = await fetch(`${srv.baseUrl}/api/notebook`);
    assert.equal(unauthNotebook.status, 401);

    // 2. Register User A
    const regA = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'SEN-Client',
      },
      body: JSON.stringify({
        fullName: 'Nguyễn Minh Anh',
        email: 'minhanh@example.com',
        password: 'Password123',
        confirmPassword: 'Password123',
        rememberMe: true,
      }),
    });
    assert.equal(regA.status, 201);
    const cookieA = extractCookie(regA);
    assert.ok(cookieA.startsWith('sen_session='));
    const bodyA = (await regA.json()) as { user: { id: string; email: string } };
    assert.equal(bodyA.user.email, 'minhanh@example.com');
    // Session token must never leak in response JSON
    assert.equal(JSON.stringify(bodyA).includes('sen_session'), false);

    // 3. Duplicate email rejected with 409
    const dupReg = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'SEN-Client',
      },
      body: JSON.stringify({
        fullName: 'Minh Anh Duplicate',
        email: 'MINHANH@example.com',
        password: 'Password123',
        confirmPassword: 'Password123',
      }),
    });
    assert.equal(dupReg.status, 409);

    // 4. Save a private record as User A
    const recA = { ...SEED_RECORDS[0], id: 'err-user-a-private', title: 'Lỗi riêng của Minh Anh' };
    const saveA = await fetch(`${srv.baseUrl}/api/notebook/records`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'SEN-Client',
        Cookie: cookieA,
      },
      body: JSON.stringify(recA),
    });
    assert.equal(saveA.status, 201);

    // 5. Register User B and verify complete account isolation
    const regB = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'SEN-Client',
      },
      body: JSON.stringify({
        fullName: 'Trần Bảo Nam',
        email: 'baonam@example.com',
        password: 'Password456',
        confirmPassword: 'Password456',
      }),
    });
    assert.equal(regB.status, 201);
    const cookieB = extractCookie(regB);

    const nbB = await fetch(`${srv.baseUrl}/api/notebook`, {
      headers: { Cookie: cookieB },
    });
    assert.equal(nbB.status, 200);
    const nbBData = (await nbB.json()) as { records: unknown[] };
    assert.equal(nbBData.records.length, 0);

    // User B cannot delete User A's record
    const delAttempt = await fetch(`${srv.baseUrl}/api/notebook/records/${recA.id}`, {
      method: 'DELETE',
      headers: {
        'X-Requested-With': 'SEN-Client',
        Cookie: cookieB,
      },
    });
    assert.equal(delAttempt.status, 404);

    // 6. Logout User A -> session rejected
    const logoutA = await fetch(`${srv.baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        'X-Requested-With': 'SEN-Client',
        Cookie: cookieA,
      },
    });
    assert.equal(logoutA.status, 200);

    const afterLogout = await fetch(`${srv.baseUrl}/api/auth/me`, {
      headers: { Cookie: cookieA },
    });
    assert.equal(afterLogout.status, 401);

    // 7. Wrong password rejected with 401
    const wrongPass = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'SEN-Client',
      },
      body: JSON.stringify({
        email: 'minhanh@example.com',
        password: 'WrongPassword!',
      }),
    });
    assert.equal(wrongPass.status, 401);

    // 8. Re-login User A -> old record still persists
    const loginA = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'SEN-Client',
      },
      body: JSON.stringify({
        email: 'minhanh@example.com',
        password: 'Password123',
        rememberMe: false,
      }),
    });
    assert.equal(loginA.status, 200);
    const cookieA2 = extractCookie(loginA);

    const nbA2 = await fetch(`${srv.baseUrl}/api/notebook`, {
      headers: { Cookie: cookieA2 },
    });
    assert.equal(nbA2.status, 200);
    const nbA2Data = (await nbA2.json()) as { records: Array<{ id: string; title: string }> };
    assert.equal(nbA2Data.records.length, 1);
    assert.equal(nbA2Data.records[0].title, 'Lỗi riêng của Minh Anh');

    // 9. Expired session returns 401 SESSION_EXPIRED
    const expiredRaw = 'expired_token_value';
    srv.db.createSession({
      tokenHash: hashSessionToken(expiredRaw),
      userId: bodyA.user.id,
      rememberMe: false,
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    });
    const expiredRes = await fetch(`${srv.baseUrl}/api/auth/me`, {
      headers: { Cookie: `sen_session=${expiredRaw}` },
    });
    assert.equal(expiredRes.status, 401);
    const expiredBody = (await expiredRes.json()) as { code: string };
    assert.equal(expiredBody.code, 'SESSION_EXPIRED');
  } finally {
    await srv.close();
  }
});
