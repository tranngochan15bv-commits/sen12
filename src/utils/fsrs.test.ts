import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateRecordStatus,
  getReviewBucket,
  isDueForReview,
  scheduleReview,
} from './fsrs';
import type { ErrorRecord, ReviewCard } from '../types/sen';

const baseNow = new Date('2026-12-15T10:00:00.000Z');

const sampleCard: ReviewCard = {
  dueAt: '2026-12-15T08:00:00.000Z',
  stability: 2,
  difficulty: 5,
  reps: 1,
  lapses: 0,
  state: 'learning',
  lastReviewAt: '2026-12-13T08:00:00.000Z',
};

test('getReviewBucket classifies overdue, due_today, and upcoming accurately', () => {
  const overdueCard: ReviewCard = { ...sampleCard, dueAt: '2026-12-13T08:00:00.000Z' };
  const todayCard: ReviewCard = { ...sampleCard, dueAt: '2026-12-15T12:00:00.000Z' };
  const upcomingCard: ReviewCard = { ...sampleCard, dueAt: '2026-12-18T12:00:00.000Z' };

  assert.equal(getReviewBucket(overdueCard, baseNow), 'overdue');
  assert.equal(getReviewBucket(todayCard, baseNow), 'due_today');
  assert.equal(getReviewBucket(upcomingCard, baseNow), 'upcoming');
  assert.equal(isDueForReview(overdueCard, baseNow), true);
  assert.equal(isDueForReview(todayCard, baseNow), true);
  assert.equal(isDueForReview(upcomingCard, baseNow), false);
});

test('scheduleReview resets reps and increments lapses on "again"', () => {
  const { nextCard, intervalDays } = scheduleReview(sampleCard, 'again', baseNow);
  assert.equal(intervalDays, 1);
  assert.equal(nextCard.reps, 0);
  assert.equal(nextCard.lapses, 1);
  assert.equal(nextCard.state, 'relearning');
  assert.ok(nextCard.difficulty > sampleCard.difficulty);
});

test('scheduleReview expands interval on "good" and "easy"', () => {
  const goodRes = scheduleReview(sampleCard, 'good', baseNow);
  const easyRes = scheduleReview(sampleCard, 'easy', baseNow);
  assert.ok(goodRes.intervalDays >= 3);
  assert.ok(easyRes.intervalDays > goodRes.intervalDays);
  assert.equal(goodRes.nextCard.reps, 2);
});

test('evaluateRecordStatus never marks mastered from a single Easy rating without practice evidence', () => {
  const rec: ErrorRecord = {
    id: 'err-1',
    title: 'Bất phương trình chứa căn',
    subject: 'Toán học',
    topic: 'Bất phương trình',
    promptText: 'Giải bất phương trình sqrt(x-1) > x-3',
    ocrText: '',
    learnerAttemptText: 'Bình phương hai vế',
    teacherCorrectionText: '',
    learnerReflection: '',
    tags: [],
    status: 'learning',
    errorCategory: 'misread_condition',
    rootCause: 'Quên xét dấu vế phải',
    firstIncorrectStepSummary: 'Bình phương khi x-3 có thể âm',
    reoccurrenceCount: 1,
    hasReadExplanation: true,
    attachments: [],
    exerciseAttempts: [],
    understandingResponses: [],
    reviewCard: {
      dueAt: '2026-12-25T10:00:00.000Z',
      stability: 5,
      difficulty: 4,
      reps: 1,
      lapses: 0,
      state: 'learning',
      lastReviewAt: baseNow.toISOString(),
    },
    reviewLogs: [
      {
        id: 'log-1',
        rating: 'easy',
        outcome: 'correct',
        feedback: 'Chọn Dễ',
        reviewedAt: baseNow.toISOString(),
      },
    ],
    confirmedHypotheses: [],
    archived: false,
    originalAttemptDate: '2026-12-10',
    createdAt: '2026-12-10T10:00:00.000Z',
    updatedAt: baseNow.toISOString(),
  };

  // Single Easy log and no practice attempt must NOT be mastered
  assert.notEqual(evaluateRecordStatus(rec, baseNow), 'mastered');

  // With 2 successful reviews AND a successful practice attempt -> mastered
  rec.reviewCard.reps = 2;
  rec.reviewLogs.push({
    id: 'log-2',
    rating: 'good',
    outcome: 'correct',
    feedback: 'Đúng hoàn toàn',
    reviewedAt: baseNow.toISOString(),
  });
  rec.exerciseAttempts.push({
    id: 'att-1',
    exerciseId: 'ex-1',
    submittedText: 'Chia 2 trường hợp x-3 < 0 và x-3 >= 0',
    score: 95,
    outcome: 'correct',
    submittedAt: baseNow.toISOString(),
  });

  assert.equal(evaluateRecordStatus(rec, baseNow), 'mastered');
});
