import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { AuthUser, UserSettings } from '../src/types/sen.ts';

export interface VerifiedFirebaseToken {
  uid: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
}

export type VerifyIdTokenFn = (idToken: string) => Promise<VerifiedFirebaseToken>;

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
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

function readConfiguredProjectId(): string {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return '';
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as { projectId?: unknown };
    const projectId = typeof parsed.projectId === 'string' ? parsed.projectId.trim() : '';
    if (!projectId || projectId === 'remixed-project-id') return '';
    return projectId;
  } catch {
    return '';
  }
}

export function createFirebaseTokenVerifier(): VerifyIdTokenFn {
  const projectId = readConfiguredProjectId();
  if (!projectId) {
    return async () => {
      throw new Error('Firebase project chưa được cấu hình (firebase-applet-config.json).');
    };
  }

  const app = getApps().length ? getApp() : initializeApp({ projectId });
  const adminAuth = getAuth(app);

  return async (idToken: string): Promise<VerifiedFirebaseToken> => {
    const decoded = await adminAuth.verifyIdToken(idToken);
    return {
      uid: decoded.uid,
      email: typeof decoded.email === 'string' ? decoded.email : undefined,
      email_verified: decoded.email_verified,
      name: typeof decoded.name === 'string' ? decoded.name : undefined,
    };
  };
}

export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return match?.[1]?.trim() || null;
}

export function createRequireFirebaseAuth(verifyIdToken: VerifyIdTokenFn) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({
        error: 'Vui lòng đăng nhập bằng Google để sử dụng Gia sư Gemini AI.',
        code: 'UNAUTHENTICATED',
      });
      return;
    }

    try {
      const decoded = await verifyIdToken(token);
      if (!decoded?.uid) {
        res.status(401).json({
          error: 'Phiên đăng nhập không hợp lệ.',
          code: 'INVALID_TOKEN',
        });
        return;
      }
      if (decoded.email_verified === false) {
        res.status(403).json({
          error: 'Tài khoản Google chưa xác minh email.',
          code: 'EMAIL_NOT_VERIFIED',
        });
        return;
      }

      req.authUser = {
        id: decoded.uid,
        email: decoded.email || '',
        fullName: decoded.name || 'Học sinh',
        createdAt: new Date().toISOString(),
      };
      next();
    } catch {
      res.status(401).json({
        error: 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.',
        code: 'SESSION_EXPIRED',
      });
    }
  };
}
