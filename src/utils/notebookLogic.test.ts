import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeProgressMetrics,
  detectCrossRecordInsights,
  filterAndSortRecords,
  getLocalDateString,
  validateBackupPayload,
} from './notebookLogic';
import { evaluateRecordStatus } from './fsrs';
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

test('evaluateRecordStatus dynamically promotes past-due learning/mastered records to due', () => {
  const pastDueLearning = makeRecord({
    id: 'past-due',
    status: 'learning',
    reviewCard: {
      dueAt: '2026-12-14T10:00:00.000Z',
      stability: 2,
      difficulty: 5,
      reps: 1,
      lapses: 0,
      state: 'review',
    },
  });
  assert.equal(evaluateRecordStatus(pastDueLearning, now), 'due');

  const futureLearning = makeRecord({
    id: 'future-learning',
    status: 'learning',
    reviewCard: {
      dueAt: '2026-12-16T10:00:00.000Z',
      stability: 2,
      difficulty: 5,
      reps: 1,
      lapses: 0,
      state: 'review',
    },
  });
  assert.equal(evaluateRecordStatus(futureLearning, now), 'learning');

  const filteredDue = filterAndSortRecords(
    [pastDueLearning, futureLearning],
    {
      query: '',
      subject: 'all',
      topic: 'all',
      category: 'all',
      status: 'due',
      sortBy: 'newest',
    },
    now
  );
  assert.deepEqual(
    filteredDue.map((r) => r.id),
    ['past-due']
  );
});

test('getLocalDateString returns YYYY-MM-DD in local calendar', () => {
  const sample = new Date(2026, 11, 5, 23, 30, 0);
  assert.equal(getLocalDateString(sample), '2026-12-05');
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
      exerciseAttempts: [
        {
          id: 'att-m2',
          exerciseId: 'ex-1',
          submittedText: 'x = 2 hoặc x = 3',
          score: 95,
          outcome: 'correct',
          submittedAt: '2026-12-14T10:00:00.000Z',
        },
      ],
      reviewCard: { dueAt: '2026-12-20T08:00:00.000Z', stability: 10, difficulty: 3, reps: 3, lapses: 0, state: 'review' },
      reviewLogs: [
        { id: 'l2', rating: 'good', outcome: 'correct', feedback: 'Đúng', reviewedAt: '2026-12-13T10:00:00.000Z' },
        { id: 'l3', rating: 'good', outcome: 'correct', feedback: 'Vững', reviewedAt: '2026-12-14T10:00:00.000Z' },
      ],
    }),
  ];

  const metrics = computeProgressMetrics(records, now);
  assert.equal(metrics.totalActive, 2);
  assert.equal(metrics.overdueCount, 1);
  assert.equal(metrics.readOnlyCount, 1);
  assert.equal(metrics.demonstratedMasteryCount, 1);
  assert.equal(metrics.reviewAccuracyPercent, 67);
});

test('detectCrossRecordInsights detects repeated misconceptions across records', () => {
  const records = [
    makeRecord({ id: '1', subject: 'Toán học', topic: 'Tích phân', errorCategory: 'misread_condition' }),
    makeRecord({ id: '2', subject: 'Toán học', topic: 'Tích phân', errorCategory: 'misread_condition' }),
  ];

  const insights = detectCrossRecordInsights(records);
  assert.ok(insights.length >= 2);
});

test('validateBackupPayload rejects malformed JSON payloads and accepts valid ones', () => {
  assert.equal(validateBackupPayload(null).valid, false);
  assert.equal(validateBackupPayload({ records: [] }).valid, false);
  assert.equal(
    validateBackupPayload({
      records: [],
      methods: [],
      settings: { displayName: 'Minh' },
    }).valid,
    false
  );
  assert.equal(
    validateBackupPayload({
      records: [{ id: '1', title: 'Thiếu trường' }],
      methods: [],
      settings: {
        displayName: 'Minh',
        subjects: [{ id: 'math', name: 'Toán học', topics: [] }],
      },
    }).valid,
    false
  );
  assert.equal(
    validateBackupPayload({
      records: [makeRecord({ id: 'ok-1' })],
      methods: [],
      settings: {
        displayName: 'Minh',
        subjects: [{ id: 'math', name: 'Toán học', topics: ['Đại số'] }],
      },
    }).valid,
    true
  );
});
