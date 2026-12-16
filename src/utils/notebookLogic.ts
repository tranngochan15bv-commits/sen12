import type {
  ErrorCategory,
  ErrorRecord,
  ErrorStatus,
} from '../types/sen.ts';
import { evaluateRecordStatus, getReviewBucket } from './fsrs.ts';
import { validateStrictBackupPayload } from './validation.ts';

export function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export interface NotebookFilters {
  query: string;
  subject: string;
  topic: string;
  category: ErrorCategory | 'all';
  status: ErrorStatus | 'all';
  includeArchived?: boolean;
  sortBy: 'newest' | 'oldest' | 'next_review' | 'most_repeated';
}

export function filterAndSortRecords(
  records: ErrorRecord[],
  filters: NotebookFilters,
  now: Date = new Date()
): ErrorRecord[] {
  const q = filters.query.trim().toLowerCase();

  const filtered = records.filter((rec) => {
    const effectiveStatus = evaluateRecordStatus(rec, now);
    if (!filters.includeArchived && rec.archived) return false;
    if (filters.subject !== 'all' && rec.subject !== filters.subject) return false;
    if (filters.topic !== 'all' && rec.topic !== filters.topic) return false;
    if (filters.category !== 'all' && rec.errorCategory !== filters.category) return false;
    if (filters.status !== 'all' && effectiveStatus !== filters.status) return false;

    if (!q) return true;

    const methodNames = rec.analysis?.methods.map((m) => m.name).join(' ') ?? '';
    const searchable = [
      rec.title,
      rec.subject,
      rec.topic,
      rec.promptText,
      rec.ocrText,
      rec.rootCause,
      rec.firstIncorrectStepSummary,
      rec.tags.join(' '),
      methodNames,
    ]
      .join(' ')
      .toLowerCase();

    return searchable.includes(q);
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (filters.sortBy) {
      case 'oldest':
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      case 'next_review':
        return new Date(a.reviewCard.dueAt).getTime() - new Date(b.reviewCard.dueAt).getTime();
      case 'most_repeated':
        return b.reoccurrenceCount - a.reoccurrenceCount;
      case 'newest':
      default:
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    }
  });

  return sorted;
}

export interface ProgressMetrics {
  totalActive: number;
  dueTodayCount: number;
  overdueCount: number;
  learningCount: number;
  masteredCount: number;
  readOnlyCount: number;
  demonstratedMasteryCount: number;
  reviewAccuracyPercent: number | null;
  totalReviewAttempts: number;
  bySubject: Array<{
    subject: string;
    total: number;
    mastered: number;
    dueOrOverdue: number;
  }>;
  byCategory: Array<{
    category: ErrorCategory;
    count: number;
  }>;
  recurringTopics: Array<{
    subject: string;
    topic: string;
    count: number;
    reoccurrences: number;
  }>;
}

export function computeProgressMetrics(
  records: ErrorRecord[],
  now: Date = new Date()
): ProgressMetrics {
  const active = records.filter((r) => !r.archived);
  let dueTodayCount = 0;
  let overdueCount = 0;
  let learningCount = 0;
  let masteredCount = 0;
  let readOnlyCount = 0;
  let demonstratedMasteryCount = 0;

  let totalReviewAttempts = 0;
  let correctReviewAttempts = 0;

  const subjectMap = new Map<
    string,
    { subject: string; total: number; mastered: number; dueOrOverdue: number }
  >();
  const categoryMap = new Map<ErrorCategory, number>();
  const topicMap = new Map<
    string,
    { subject: string; topic: string; count: number; reoccurrences: number }
  >();

  for (const rec of active) {
    const bucket = getReviewBucket(rec.reviewCard, now);
    const effectiveStatus = evaluateRecordStatus(rec, now);
    if (bucket === 'due_today') dueTodayCount += 1;
    if (bucket === 'overdue') overdueCount += 1;

    if (effectiveStatus === 'mastered') {
      masteredCount += 1;
      demonstratedMasteryCount += 1;
    } else if (effectiveStatus === 'learning' || effectiveStatus === 'due') {
      learningCount += 1;
    }

    if (rec.hasReadExplanation && effectiveStatus !== 'mastered') {
      readOnlyCount += 1;
    }

    for (const log of rec.reviewLogs) {
      totalReviewAttempts += 1;
      if (log.outcome === 'correct') {
        correctReviewAttempts += 1;
      }
    }

    const subjEntry = subjectMap.get(rec.subject) ?? {
      subject: rec.subject,
      total: 0,
      mastered: 0,
      dueOrOverdue: 0,
    };
    subjEntry.total += 1;
    if (effectiveStatus === 'mastered') subjEntry.mastered += 1;
    if (bucket === 'due_today' || bucket === 'overdue') subjEntry.dueOrOverdue += 1;
    subjectMap.set(rec.subject, subjEntry);

    categoryMap.set(rec.errorCategory, (categoryMap.get(rec.errorCategory) ?? 0) + 1);

    const topicKey = `${rec.subject}::${rec.topic || 'Chưa phân loại'}`;
    const topicEntry = topicMap.get(topicKey) ?? {
      subject: rec.subject,
      topic: rec.topic || 'Chưa phân loại',
      count: 0,
      reoccurrences: 0,
    };
    topicEntry.count += 1;
    topicEntry.reoccurrences += rec.reoccurrenceCount;
    topicMap.set(topicKey, topicEntry);
  }

  return {
    totalActive: active.length,
    dueTodayCount,
    overdueCount,
    learningCount,
    masteredCount,
    readOnlyCount,
    demonstratedMasteryCount,
    reviewAccuracyPercent:
      totalReviewAttempts > 0
        ? Math.round((correctReviewAttempts / totalReviewAttempts) * 100)
        : null,
    totalReviewAttempts,
    bySubject: Array.from(subjectMap.values()).sort((a, b) => b.total - a.total),
    byCategory: Array.from(categoryMap.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count),
    recurringTopics: Array.from(topicMap.values()).sort(
      (a, b) => b.reoccurrences - a.reoccurrences || b.count - a.count
    ),
  };
}

export interface CrossRecordInsight {
  id: string;
  title: string;
  description: string;
  recordIds: string[];
  subject: string;
  suggestionType: 'recurring_misconception' | 'shared_topic' | 'revisit_prerequisite';
}

export function detectCrossRecordInsights(records: ErrorRecord[]): CrossRecordInsight[] {
  const active = records.filter((r) => !r.archived);
  const insights: CrossRecordInsight[] = [];

  // Group by subject + errorCategory
  const catGroups = new Map<string, ErrorRecord[]>();
  for (const rec of active) {
    const key = `${rec.subject}::${rec.errorCategory}`;
    const list = catGroups.get(key) ?? [];
    list.push(rec);
    catGroups.set(key, list);
  }

  for (const [key, list] of catGroups.entries()) {
    if (list.length >= 2) {
      const [subject, cat] = key.split('::');
      insights.push({
        id: `insight-cat-${key}`,
        title: `Lỗi lặp lại ở môn ${subject}`,
        description: `Bạn có ${list.length} bản ghi cùng nhóm nguyên nhân "${ERROR_CATEGORY_LABELS[cat as ErrorCategory] ?? cat}". Nên luyện lại lộ trình tư duy và đối chiếu điều kiện áp dụng trước khi giải nhanh.`,
        recordIds: list.map((r) => r.id),
        subject,
        suggestionType: 'recurring_misconception',
      });
    }
  }

  // Group by subject + topic
  const topicGroups = new Map<string, ErrorRecord[]>();
  for (const rec of active) {
    if (!rec.topic) continue;
    const key = `${rec.subject}::${rec.topic}`;
    const list = topicGroups.get(key) ?? [];
    list.push(rec);
    topicGroups.set(key, list);
  }

  for (const [key, list] of topicGroups.entries()) {
    if (list.length >= 2) {
      const [subject, topic] = key.split('::');
      insights.push({
        id: `insight-topic-${key}`,
        title: `Chủ đề cần củng cố: ${topic}`,
        description: `Có ${list.length} lỗi sai tập trung tại chủ đề ${topic} (${subject}). Có thể tổng hợp thành một phương pháp dùng chung trong Phòng tư duy.`,
        recordIds: list.map((r) => r.id),
        subject,
        suggestionType: 'shared_topic',
      });
    }
  }

  return insights;
}

export const ERROR_CATEGORY_LABELS: Record<ErrorCategory, string> = {
  conceptual: 'Hiểu sai bản chất',
  missing_prerequisite: 'Thiếu kiến thức nền',
  misread_condition: 'Đọc thiếu điều kiện',
  calculation_slip: 'Sai sót tính toán',
  strategy_choice: 'Chọn chiến lược chưa hợp',
  other: 'Nguyên nhân khác',
};

export const ERROR_STATUS_LABELS: Record<ErrorStatus, string> = {
  new: 'Mới lưu',
  learning: 'Đang học',
  due: 'Cần ôn tập',
  mastered: 'Đã làm chủ',
};

export const DIFFICULTY_LABELS: Record<string, string> = {
  foundation: '1. Nền tảng',
  near_transfer: '2. Vận dụng gần',
  variation: '3. Biến thể điều kiện',
  mixed_application: '4. Vận dụng kết hợp',
  challenge: '5. Thử thách tự chọn cách giải',
};

export function validateBackupPayload(data: unknown): {
  valid: boolean;
  error?: string;
} {
  const res = validateStrictBackupPayload(data);
  return res.valid ? { valid: true } : { valid: false, error: res.error };
}
