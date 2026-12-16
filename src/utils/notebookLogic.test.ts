import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeProgressMetrics,
  detectCrossRecordInsights,
  filterAndSortRecords,
  validateBackupPayload,
} from './notebookLogic';
import type { ErrorRecord } from '../types/sen';

const now = new Date('2026-12-15T10:00:00.000Z');

const makeRecord = (overrides: Partial<ErrorRecord>): ErrorRecord => ({
  id: 'id-1',
  title: 'Mẫu bài toán',
  subject: 'Toán học',
  topic: 'Phương trình',
  promptText: 'Giải x^2 - 5x + 6 = 0',
  ocrText: '',
  learnerAttemptText: 'x = 1',
  teacherCorrectionText: '',
  learnerReflection: '',
  tags: ['đại số'],
  status: 'learning',
  errorCategory: 'conceptual',
  rootCause: 'Nhẩm nghiệm sai dấu',
  firstIncorrectStepSummary: 'Bước tách nhân tử',
  reoccurrenceCount: 1,
  hasReadExplanation: true,
  attachments: [],
  exerciseAttempts: [],
  understandingResponses: [],
  reviewCard: {
    dueAt: '2026-12-15T09:00:00.000Z',
    stability: 1,
    difficulty: 5,
    reps: 1,
    lapses: 0,
    state: 'learning',
  },
  reviewLogs: [],
  confirmedHypotheses: [],
  archived: false,
  originalAttemptDate: '2026-12-12',
  createdAt: '2026-12-12T10:00:00.000Z',
  updatedAt: '2026-12-12T10:00:00.000Z',
  ...overrides,
});

test('filterAndSortRecords filters by query, subject, status and excludes archived by default', () => {
  const records = [
    makeRecord({ id: '1', title: 'Đạo hàm hàm hợp', subject: 'Toán học', status: 'due', reoccurrenceCount: 3 }),
    makeRecord({ id: '2', title: 'Định luật Ôm toàn mạch', subject: 'Vật lý', status: 'mastered', reoccurrenceCount: 1 }),
    makeRecord({ id: '3', title: 'Bài đã lưu trữ', subject: 'Toán học', archived: true }),
  ];

  const bySubject = filterAndSortRecords(records, {
    query: '',
    subject: 'Toán học',
    topic: 'all',
    category: 'all',
    status: 'all',
    sortBy: 'newest',
  });
  assert.equal(bySubject.length, 1);
  assert.equal(bySubject[0].id, '1');

  const byQuery = filterAndSortRecords(records, {
    query: 'Ôm',
    subject: 'all',
    topic: 'all',
    category: 'all',
    status: 'all',
    sortBy: 'newest',
  });
  assert.equal(byQuery.length, 1);
  assert.equal(byQuery[0].id, '2');
});

test('computeProgressMetrics distinguishes readOnly vs demonstratedMastery and counts due/overdue', () => {
  const records = [
    makeRecord({
      id: '1',
      status: 'due',
      hasReadExplanation: true,
      reviewCard: { dueAt: '2026-12-13T08:00:00.000Z', stability: 1, difficulty: 5, reps: 0, lapses: 0, state: 'new' },
      reviewLogs: [{ id: 'l1', rating: 'again', outcome: 'incorrect', feedback: 'Sai', reviewedAt: '2026-12-14T10:00:00.000Z' }],
    }),
    makeRecord({
      id: '2',
      status: 'mastered',
      hasReadExplanation: true,
      reviewCard: { dueAt: '2026-12-20T08:00:00.000Z', stability: 10, difficulty: 3, reps: 3, lapses: 0, state: 'review' },
      reviewLogs: [{ id: 'l2', rating: 'good', outcome: 'correct', feedback: 'Đúng', reviewedAt: '2026-12-14T10:00:00.000Z' }],
    }),
  ];

  const metrics = computeProgressMetrics(records, now);
  assert.equal(metrics.totalActive, 2);
  assert.equal(metrics.overdueCount, 1);
  assert.equal(metrics.readOnlyCount, 1);
  assert.equal(metrics.demonstratedMasteryCount, 1);
  assert.equal(metrics.reviewAccuracyPercent, 50);
});

test('detectCrossRecordInsights detects repeated misconceptions across records', () => {
  const records = [
    makeRecord({ id: '1', subject: 'Toán học', topic: 'Tích phân', errorCategory: 'misread_condition' }),
    makeRecord({ id: '2', subject: 'Toán học', topic: 'Tích phân', errorCategory: 'misread_condition' }),
  ];

  const insights = detectCrossRecordInsights(records);
  assert.ok(insights.length >= 2);
});

test('validateBackupPayload rejects malformed JSON payloads', () => {
  assert.equal(validateBackupPayload(null).valid, false);
  assert.equal(validateBackupPayload({ records: [] }).valid, false);
  assert.equal(
    validateBackupPayload({
      records: [],
      methods: [],
      settings: { displayName: 'Minh' },
    }).valid,
    true
  );
});
