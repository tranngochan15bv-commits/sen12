import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  AiUsageLogEntry,
  AiUsageSummary,
  AuthUser,
  ErrorRecord,
  GeminiModelId,
  MethodLibraryItem,
  UserSettings,
} from '../src/types/sen.ts';

export const DAILY_AI_LIMIT = 40;
export const MINUTE_AI_LIMIT = 6;

export interface StoredUserRow {
  id: string;
  email: string;
  full_name: string;
  password_hash: string;
  settings_json: string;
  created_at: string;
  updated_at: string;
}

export interface StoredSessionRow {
  token_hash: string;
  user_id: string;
  remember_me: number;
  expires_at: string;
  created_at: string;
  last_seen_at: string;
}

export interface SenDatabase {
  close: () => void;
  createUser: (params: {
    id: string;
    email: string;
    fullName: string;
    passwordHash: string;
    settings: UserSettings;
  }) => AuthUser;
  findUserByEmail: (email: string) => StoredUserRow | undefined;
  findUserById: (id: string) => StoredUserRow | undefined;
  getUserSettings: (userId: string) => UserSettings | null;
  updateUserProfileAndSettings: (params: {
    userId: string;
    fullName?: string;
    settings: UserSettings;
  }) => AuthUser | null;
  createSession: (params: {
    tokenHash: string;
    userId: string;
    rememberMe: boolean;
    expiresAt: string;
  }) => void;
  findSessionByHash: (tokenHash: string) => StoredSessionRow | undefined;
  touchSession: (tokenHash: string) => void;
  deleteSessionByHash: (tokenHash: string) => void;
  deleteExpiredSessions: (nowIso?: string) => void;
  listRecordsByUser: (userId: string) => ErrorRecord[];
  getRecordByUser: (userId: string, recordId: string) => ErrorRecord | null;
  upsertRecordForUser: (userId: string, record: ErrorRecord) => ErrorRecord;
  deleteRecordForUser: (userId: string, recordId: string) => boolean;
  listMethodsByUser: (userId: string) => MethodLibraryItem[];
  upsertMethodForUser: (userId: string, method: MethodLibraryItem) => MethodLibraryItem;
  replaceAllNotebookDataForUser: (params: {
    userId: string;
    records: ErrorRecord[];
    methods: MethodLibraryItem[];
    settings?: UserSettings;
  }) => void;
  clearAllNotebookDataForUser: (userId: string, resetSettings: UserSettings) => void;
  logAiUsage: (params: {
    userId: string;
    endpoint: string;
    model: string;
    status: 'success' | 'error' | 'rate_limited';
    latencyMs: number;
    errorCode?: string | null;
  }) => void;
  getAiUsageStatsForUser: (
    userId: string,
    primaryModel?: GeminiModelId
  ) => AiUsageSummary;
}

export function createDatabase(dbFilePath?: string): SenDatabase {
  let targetPath =
    dbFilePath ||
    process.env.SEN_DB_PATH ||
    path.resolve(process.cwd(), '.data', 'sen.db');

  let db: DatabaseSync;
  if (targetPath !== ':memory:') {
    try {
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      db = new DatabaseSync(targetPath);
    } catch {
      targetPath = path.join(os.tmpdir(), 'sen-data', 'sen.db');
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      db = new DatabaseSync(targetPath);
    }
  } else {
    db = new DatabaseSync(':memory:');
  }

  db.exec('PRAGMA foreign_keys = ON;');
  if (targetPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      settings_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      remember_me INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

    CREATE TABLE IF NOT EXISTS error_records (
      id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_error_records_user ON error_records(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS methods (
      id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_methods_user ON methods(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS ai_usage_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      endpoint TEXT NOT NULL,
      model TEXT NOT NULL,
      status TEXT NOT NULL,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      error_code TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_ai_usage_user_time ON ai_usage_logs(user_id, created_at DESC);
  `);

  const stmtInsertUser = db.prepare(`
    INSERT INTO users (id, email, full_name, password_hash, settings_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const stmtFindUserByEmail = db.prepare(`SELECT * FROM users WHERE email = ?`);
  const stmtFindUserById = db.prepare(`SELECT * FROM users WHERE id = ?`);
  const stmtUpdateUser = db.prepare(`
    UPDATE users SET full_name = ?, settings_json = ?, updated_at = ? WHERE id = ?
  `);

  const stmtCreateSession = db.prepare(`
    INSERT INTO sessions (token_hash, user_id, remember_me, expires_at, created_at, last_seen_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const stmtFindSession = db.prepare(`SELECT * FROM sessions WHERE token_hash = ?`);
  const stmtTouchSession = db.prepare(`UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?`);
  const stmtDeleteSession = db.prepare(`DELETE FROM sessions WHERE token_hash = ?`);
  const stmtDeleteExpiredSessions = db.prepare(`DELETE FROM sessions WHERE expires_at <= ?`);

  const stmtListRecords = db.prepare(`
    SELECT payload_json FROM error_records WHERE user_id = ? ORDER BY created_at DESC
  `);
  const stmtGetRecord = db.prepare(`
    SELECT payload_json FROM error_records WHERE user_id = ? AND id = ?
  `);
  const stmtUpsertRecord = db.prepare(`
    INSERT INTO error_records (id, user_id, payload_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(user_id, id) DO UPDATE SET
      payload_json = excluded.payload_json,
      updated_at = excluded.updated_at
  `);
  const stmtDeleteRecord = db.prepare(`
    DELETE FROM error_records WHERE user_id = ? AND id = ?
  `);

  const stmtListMethods = db.prepare(`
    SELECT payload_json FROM methods WHERE user_id = ? ORDER BY created_at DESC
  `);
  const stmtUpsertMethod = db.prepare(`
    INSERT INTO methods (id, user_id, payload_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(user_id, id) DO UPDATE SET
      payload_json = excluded.payload_json,
      updated_at = excluded.updated_at
  `);

  const stmtClearRecords = db.prepare(`DELETE FROM error_records WHERE user_id = ?`);
  const stmtClearMethods = db.prepare(`DELETE FROM methods WHERE user_id = ?`);

  const stmtInsertAiLog = db.prepare(`
    INSERT INTO ai_usage_logs (user_id, endpoint, model, status, latency_ms, error_code, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const stmtCountAiSince = db.prepare(`
    SELECT COUNT(*) AS cnt FROM ai_usage_logs
    WHERE user_id = ? AND status != 'rate_limited' AND created_at >= ?
  `);
  const stmtRecentAiLogs = db.prepare(`
    SELECT id, endpoint, model, status, latency_ms, error_code, created_at
    FROM ai_usage_logs
    WHERE user_id = ?
    ORDER BY id DESC
    LIMIT 10
  `);

  return {
    close() {
      db.close();
    },

    createUser({ id, email, fullName, passwordHash, settings }) {
      const now = new Date().toISOString();
      stmtInsertUser.run(
        id,
        email,
        fullName,
        passwordHash,
        JSON.stringify(settings),
        now,
        now
      );
      return { id, email, fullName, createdAt: now };
    },

    findUserByEmail(email) {
      return stmtFindUserByEmail.get(email) as StoredUserRow | undefined;
    },

    findUserById(id) {
      return stmtFindUserById.get(id) as StoredUserRow | undefined;
    },

    getUserSettings(userId) {
      const row = stmtFindUserById.get(userId) as StoredUserRow | undefined;
      if (!row) return null;
      return JSON.parse(row.settings_json) as UserSettings;
    },

    updateUserProfileAndSettings({ userId, fullName, settings }) {
      const row = stmtFindUserById.get(userId) as StoredUserRow | undefined;
      if (!row) return null;
      const now = new Date().toISOString();
      const nextFullName = fullName?.trim() || row.full_name;
      stmtUpdateUser.run(nextFullName, JSON.stringify(settings), now, userId);
      return {
        id: row.id,
        email: row.email,
        fullName: nextFullName,
        createdAt: row.created_at,
      };
    },

    createSession({ tokenHash, userId, rememberMe, expiresAt }) {
      const now = new Date().toISOString();
      stmtCreateSession.run(tokenHash, userId, rememberMe ? 1 : 0, expiresAt, now, now);
    },

    findSessionByHash(tokenHash) {
      return stmtFindSession.get(tokenHash) as StoredSessionRow | undefined;
    },

    touchSession(tokenHash) {
      stmtTouchSession.run(new Date().toISOString(), tokenHash);
    },

    deleteSessionByHash(tokenHash) {
      stmtDeleteSession.run(tokenHash);
    },

    deleteExpiredSessions(nowIso = new Date().toISOString()) {
      stmtDeleteExpiredSessions.run(nowIso);
    },

    listRecordsByUser(userId) {
      const rows = stmtListRecords.all(userId) as Array<{ payload_json: string }>;
      return rows.map((r) => JSON.parse(r.payload_json) as ErrorRecord);
    },

    getRecordByUser(userId, recordId) {
      const row = stmtGetRecord.get(userId, recordId) as { payload_json: string } | undefined;
      return row ? (JSON.parse(row.payload_json) as ErrorRecord) : null;
    },

    upsertRecordForUser(userId, record) {
      const now = new Date().toISOString();
      const createdAt = record.createdAt || now;
      const updatedAt = record.updatedAt || now;
      const normalized: ErrorRecord = { ...record, createdAt, updatedAt };
      stmtUpsertRecord.run(
        normalized.id,
        userId,
        JSON.stringify(normalized),
        createdAt,
        updatedAt
      );
      return normalized;
    },

    deleteRecordForUser(userId, recordId) {
      const result = stmtDeleteRecord.run(userId, recordId);
      return Number(result.changes) > 0;
    },

    listMethodsByUser(userId) {
      const rows = stmtListMethods.all(userId) as Array<{ payload_json: string }>;
      return rows.map((r) => JSON.parse(r.payload_json) as MethodLibraryItem);
    },

    upsertMethodForUser(userId, method) {
      const now = new Date().toISOString();
      const createdAt = method.createdAt || now;
      const updatedAt = method.updatedAt || now;
      const normalized: MethodLibraryItem = { ...method, createdAt, updatedAt };
      stmtUpsertMethod.run(
        normalized.id,
        userId,
        JSON.stringify(normalized),
        createdAt,
        updatedAt
      );
      return normalized;
    },

    replaceAllNotebookDataForUser({ userId, records, methods, settings }) {
      db.exec('BEGIN');
      try {
        stmtClearRecords.run(userId);
        stmtClearMethods.run(userId);
        for (const rec of records) {
          const now = new Date().toISOString();
          stmtUpsertRecord.run(
            rec.id,
            userId,
            JSON.stringify(rec),
            rec.createdAt || now,
            rec.updatedAt || now
          );
        }
        for (const m of methods) {
          const now = new Date().toISOString();
          stmtUpsertMethod.run(
            m.id,
            userId,
            JSON.stringify(m),
            m.createdAt || now,
            m.updatedAt || now
          );
        }
        if (settings) {
          const row = stmtFindUserById.get(userId) as StoredUserRow | undefined;
          if (row) {
            stmtUpdateUser.run(
              row.full_name,
              JSON.stringify(settings),
              new Date().toISOString(),
              userId
            );
          }
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },

    clearAllNotebookDataForUser(userId, resetSettings) {
      db.exec('BEGIN');
      try {
        stmtClearRecords.run(userId);
        stmtClearMethods.run(userId);
        const row = stmtFindUserById.get(userId) as StoredUserRow | undefined;
        if (row) {
          stmtUpdateUser.run(
            row.full_name,
            JSON.stringify(resetSettings),
            new Date().toISOString(),
            userId
          );
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },

    logAiUsage({ userId, endpoint, model, status, latencyMs, errorCode = null }) {
      stmtInsertAiLog.run(
        userId,
        endpoint,
        model,
        status,
        Math.max(0, Math.round(latencyMs)),
        errorCode,
        new Date().toISOString()
      );
    },

    getAiUsageStatsForUser(userId, primaryModel = 'gemini-3.5-flash-lite') {
      const now = Date.now();
      const dayAgoIso = new Date(now - 24 * 60 * 60 * 1000).toISOString();
      const minAgoIso = new Date(now - 60 * 1000).toISOString();

      const dayRow = stmtCountAiSince.get(userId, dayAgoIso) as { cnt: number };
      const minRow = stmtCountAiSince.get(userId, minAgoIso) as { cnt: number };
      const recentRows = stmtRecentAiLogs.all(userId) as Array<{
        id: number;
        endpoint: string;
        model: string;
        status: string;
        latency_ms: number;
        error_code: string | null;
        created_at: string;
      }>;

      const usedToday = Number(dayRow?.cnt || 0);
      const usedLastMinute = Number(minRow?.cnt || 0);

      const recentLogs: AiUsageLogEntry[] = recentRows.map((r) => ({
        id: Number(r.id),
        endpoint: r.endpoint,
        model: r.model,
        status: r.status,
        latencyMs: Number(r.latency_ms),
        errorCode: r.error_code,
        createdAt: r.created_at,
      }));

      return {
        usedToday,
        dailyLimit: DAILY_AI_LIMIT,
        usedLastMinute,
        minuteLimit: MINUTE_AI_LIMIT,
        remainingToday: Math.max(0, DAILY_AI_LIMIT - usedToday),
        primaryModel,
        recentLogs,
      };
    },
  };
}
