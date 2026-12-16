import type { AiUsageLogEntry, AiUsageSummary, GeminiModelId } from '../src/types/sen.ts';

export const DAILY_AI_LIMIT = 40;
export const MINUTE_AI_LIMIT = 6;
export const GLOBAL_MINUTE_AI_LIMIT = 30;
export const GLOBAL_DAILY_AI_LIMIT = 500;

export type AiReservationResult =
  | { allowed: true; logId: number }
  | {
      allowed: false;
      code: 'USER_RATE_LIMIT' | 'GLOBAL_RATE_LIMIT';
      message: string;
      usage: AiUsageSummary;
    };

interface InternalLogEntry {
  id: number;
  userId: string;
  endpoint: string;
  model: string;
  status: string;
  latencyMs: number;
  errorCode: string | null;
  createdAtMs: number;
  createdAt: string;
}

export interface AiRateLimiter {
  reserveAiUsageSlot: (params: {
    userId: string;
    endpoint: string;
    model: GeminiModelId;
  }) => AiReservationResult;
  finalizeAiUsageSlot: (params: {
    logId: number;
    model: string;
    status: 'success' | 'error';
    latencyMs: number;
    errorCode?: string | null;
  }) => void;
  logAiUsage: (params: {
    userId: string;
    endpoint: string;
    model: string;
    status: string;
    latencyMs: number;
    errorCode?: string | null;
  }) => number;
  getAiUsageStatsForUser: (userId: string, primaryModel?: GeminiModelId) => AiUsageSummary;
}

const MAX_RETAINED_LOGS = 5000;

export function createAiRateLimiter(): AiRateLimiter {
  let nextId = 1;
  const logs: InternalLogEntry[] = [];

  function pruneOldLogs(nowMs: number) {
    const dayAgoMs = nowMs - 24 * 60 * 60 * 1000;
    while (logs.length > 0 && (logs[0].createdAtMs < dayAgoMs || logs.length > MAX_RETAINED_LOGS)) {
      logs.shift();
    }
  }

  function isCountedStatus(status: string): boolean {
    return status !== 'rate_limited';
  }

  function buildUsageStats(userId: string, primaryModel: GeminiModelId): AiUsageSummary {
    const nowMs = Date.now();
    const dayAgoMs = nowMs - 24 * 60 * 60 * 1000;
    const minAgoMs = nowMs - 60 * 1000;

    let usedToday = 0;
    let usedLastMinute = 0;
    const recent: AiUsageLogEntry[] = [];

    for (let i = logs.length - 1; i >= 0; i -= 1) {
      const entry = logs[i];
      if (entry.userId !== userId) continue;
      if (isCountedStatus(entry.status)) {
        if (entry.createdAtMs >= dayAgoMs) usedToday += 1;
        if (entry.createdAtMs >= minAgoMs) usedLastMinute += 1;
      }
      if (recent.length < 10) {
        recent.push({
          id: entry.id,
          endpoint: entry.endpoint,
          model: entry.model,
          status: entry.status,
          latencyMs: entry.latencyMs,
          errorCode: entry.errorCode,
          createdAt: entry.createdAt,
        });
      }
    }

    return {
      usedToday,
      dailyLimit: DAILY_AI_LIMIT,
      usedLastMinute,
      minuteLimit: MINUTE_AI_LIMIT,
      remainingToday: Math.max(0, DAILY_AI_LIMIT - usedToday),
      primaryModel,
      recentLogs: recent,
    };
  }

  function pushEntry(params: {
    userId: string;
    endpoint: string;
    model: string;
    status: string;
    latencyMs: number;
    errorCode: string | null;
    nowMs: number;
  }): number {
    const id = nextId++;
    logs.push({
      id,
      userId: params.userId,
      endpoint: params.endpoint,
      model: params.model,
      status: params.status,
      latencyMs: Math.max(0, Math.round(params.latencyMs)),
      errorCode: params.errorCode,
      createdAtMs: params.nowMs,
      createdAt: new Date(params.nowMs).toISOString(),
    });
    return id;
  }

  return {
    reserveAiUsageSlot({ userId, endpoint, model }) {
      const nowMs = Date.now();
      pruneOldLogs(nowMs);
      const dayAgoMs = nowMs - 24 * 60 * 60 * 1000;
      const minAgoMs = nowMs - 60 * 1000;

      let userMin = 0;
      let userDay = 0;
      let globalMin = 0;
      let globalDay = 0;

      for (const entry of logs) {
        if (!isCountedStatus(entry.status)) continue;
        if (entry.createdAtMs >= dayAgoMs) {
          globalDay += 1;
          if (entry.userId === userId) userDay += 1;
        }
        if (entry.createdAtMs >= minAgoMs) {
          globalMin += 1;
          if (entry.userId === userId) userMin += 1;
        }
      }

      if (userMin >= MINUTE_AI_LIMIT) {
        pushEntry({
          userId,
          endpoint,
          model,
          status: 'rate_limited',
          latencyMs: 0,
          errorCode: 'MINUTE_RATE_LIMIT',
          nowMs,
        });
        return {
          allowed: false,
          code: 'USER_RATE_LIMIT',
          message: `Bạn đã gửi ${MINUTE_AI_LIMIT} yêu cầu Gemini AI trong 1 phút. Vui lòng đợi ít giây để tránh chạm ngưỡng Free Tier.`,
          usage: buildUsageStats(userId, model),
        };
      }

      if (userDay >= DAILY_AI_LIMIT) {
        pushEntry({
          userId,
          endpoint,
          model,
          status: 'rate_limited',
          latencyMs: 0,
          errorCode: 'DAILY_RATE_LIMIT',
          nowMs,
        });
        return {
          allowed: false,
          code: 'USER_RATE_LIMIT',
          message: `Bạn đã dùng hết ${DAILY_AI_LIMIT} lượt Gemini AI trong 24 giờ qua. Bạn vẫn có thể thêm lỗi sai và tự ôn tập bình thường.`,
          usage: buildUsageStats(userId, model),
        };
      }

      if (globalMin >= GLOBAL_MINUTE_AI_LIMIT || globalDay >= GLOBAL_DAILY_AI_LIMIT) {
        pushEntry({
          userId,
          endpoint,
          model,
          status: 'rate_limited',
          latencyMs: 0,
          errorCode: 'GLOBAL_RATE_LIMIT',
          nowMs,
        });
        return {
          allowed: false,
          code: 'GLOBAL_RATE_LIMIT',
          message:
            'Hệ thống Gemini AI dùng chung đang đạt ngưỡng an toàn tạm thời. Vui lòng thử lại sau ít phút.',
          usage: buildUsageStats(userId, model),
        };
      }

      const logId = pushEntry({
        userId,
        endpoint,
        model,
        status: 'pending',
        latencyMs: 0,
        errorCode: null,
        nowMs,
      });
      return { allowed: true, logId };
    },

    finalizeAiUsageSlot({ logId, model, status, latencyMs, errorCode = null }) {
      const target = logs.find((entry) => entry.id === logId);
      if (!target) return;
      target.model = model;
      target.status = status;
      target.latencyMs = Math.max(0, Math.round(latencyMs));
      target.errorCode = errorCode;
    },

    logAiUsage({ userId, endpoint, model, status, latencyMs, errorCode = null }) {
      const nowMs = Date.now();
      pruneOldLogs(nowMs);
      return pushEntry({
        userId,
        endpoint,
        model,
        status,
        latencyMs,
        errorCode,
        nowMs,
      });
    },

    getAiUsageStatsForUser(userId, primaryModel = 'gemini-3.5-flash-lite') {
      pruneOldLogs(Date.now());
      return buildUsageStats(userId, primaryModel);
    },
  };
}
