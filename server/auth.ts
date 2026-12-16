import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { AuthUser, UserSettings } from '../src/types/sen.ts';
import type { SenDatabase } from './db.ts';

export const SESSION_COOKIE_NAME = 'sen_session';
const REMEMBER_ME_DAYS = 30;
const SHORT_SESSION_HOURS = 24;

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
  sessionTokenHash?: string;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function validateRegistrationInput(body: {
  fullName?: unknown;
  email?: unknown;
  password?: unknown;
  confirmPassword?: unknown;
}): { valid: true; fullName: string; email: string; password: string } | { valid: false; error: string } {
  const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
  const email = typeof body.email === 'string' ? normalizeEmail(body.email) : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const confirmPassword =
    typeof body.confirmPassword === 'string' ? body.confirmPassword : undefined;

  if (fullName.length < 2 || fullName.length > 80) {
    return { valid: false, error: 'Họ tên phải từ 2 đến 80 ký tự.' };
  }
  if (!isValidEmail(email)) {
    return { valid: false, error: 'Địa chỉ email không đúng định dạng.' };
  }
  if (password.length < 6 || password.length > 128) {
    return { valid: false, error: 'Mật khẩu phải có ít nhất 6 ký tự.' };
  }
  if (confirmPassword !== undefined && password !== confirmPassword) {
    return { valid: false, error: 'Mật khẩu xác nhận không khớp.' };
  }

  return { valid: true, fullName, email, password };
}

export function validateLoginInput(body: {
  email?: unknown;
  password?: unknown;
}): { valid: true; email: string; password: string } | { valid: false; error: string } {
  const email = typeof body.email === 'string' ? normalizeEmail(body.email) : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!isValidEmail(email)) {
    return { valid: false, error: 'Vui lòng nhập email hợp lệ.' };
  }
  if (!password) {
    return { valid: false, error: 'Vui lòng nhập mật khẩu.' };
  }
  return { valid: true, email, password };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) return false;
  const expectedBuf = Buffer.from(hexDigest, 'hex');
  const actualBuf = crypto.scryptSync(password, salt, 64);
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function computeSessionExpiry(rememberMe: boolean): string {
  const ms = rememberMe
    ? REMEMBER_ME_DAYS * 24 * 60 * 60 * 1000
    : SHORT_SESSION_HOURS * 60 * 60 * 1000;
  return new Date(Date.now() + ms).toISOString();
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    if (key) {
      result[key] = decodeURIComponent(val);
    }
  }
  return result;
}

function isRequestHttps(req: Request): boolean {
  return req.secure || req.get('x-forwarded-proto') === 'https';
}

function buildCookieString(
  req: Request,
  value: string,
  maxAgeSeconds?: number
): string {
  const https = isRequestHttps(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
  ];

  if (typeof maxAgeSeconds === 'number') {
    attrs.push(`Max-Age=${maxAgeSeconds}`);
  }

  if (https) {
    attrs.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }

  return attrs.join('; ');
}

export function setSessionCookie(
  req: Request,
  res: Response,
  rawToken: string,
  rememberMe: boolean
): void {
  const maxAge = rememberMe ? REMEMBER_ME_DAYS * 24 * 60 * 60 : undefined;
  res.setHeader('Set-Cookie', buildCookieString(req, rawToken, maxAge));
}

export function clearSessionCookie(req: Request, res: Response): void {
  res.setHeader('Set-Cookie', buildCookieString(req, '', 0));
}

export function buildDefaultUserSettings(
  template: UserSettings,
  displayName: string
): UserSettings {
  return {
    ...template,
    displayName,
    subjects: template.subjects.map((s) => ({ ...s, topics: [...s.topics] })),
    dismissedCrossInsights: [],
  };
}

export function createRequireCsrfHeader() {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      next();
      return;
    }
    const header = req.get('x-requested-with');
    if (header !== 'SEN-Client') {
      res.status(403).json({
        error: 'Yêu cầu bị từ chối do thiếu xác thực CSRF hợp lệ.',
        code: 'CSRF_REQUIRED',
      });
      return;
    }
    next();
  };
}

export function createRequireAuth(db: SenDatabase) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const cookies = parseCookies(req.headers.cookie);
    const rawToken = cookies[SESSION_COOKIE_NAME];

    if (!rawToken) {
      res.status(401).json({
        error: 'Vui lòng đăng nhập để truy cập sổ tay cá nhân.',
        code: 'UNAUTHENTICATED',
      });
      return;
    }

    const tokenHash = hashSessionToken(rawToken);
    const session = db.findSessionByHash(tokenHash);

    if (!session) {
      clearSessionCookie(req, res);
      res.status(401).json({
        error: 'Phiên đăng nhập không hợp lệ hoặc đã đăng xuất.',
        code: 'SESSION_INVALID',
      });
      return;
    }

    if (new Date(session.expires_at).getTime() <= Date.now()) {
      db.deleteSessionByHash(tokenHash);
      clearSessionCookie(req, res);
      res.status(401).json({
        error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
        code: 'SESSION_EXPIRED',
      });
      return;
    }

    const userRow = db.findUserById(session.user_id);
    if (!userRow) {
      db.deleteSessionByHash(tokenHash);
      clearSessionCookie(req, res);
      res.status(401).json({
        error: 'Tài khoản không tồn tại. Vui lòng đăng nhập lại.',
        code: 'USER_NOT_FOUND',
      });
      return;
    }

    db.touchSession(tokenHash);
    req.authUser = {
      id: userRow.id,
      email: userRow.email,
      fullName: userRow.full_name,
      createdAt: userRow.created_at,
    };
    req.sessionTokenHash = tokenHash;
    next();
  };
}
