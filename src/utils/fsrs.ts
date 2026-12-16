import type { ErrorRecord, ErrorStatus, ReviewCard, ReviewRating } from '../types/sen.ts';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type ReviewBucket = 'overdue' | 'due_today' | 'upcoming';

export function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function getReviewBucket(card: ReviewCard, now: Date = new Date()): ReviewBucket {
  const dueDate = new Date(card.dueAt);
  const todayStart = startOfLocalDay(now).getTime();
  const tomorrowStart = todayStart + MS_PER_DAY;
  const dueTime = dueDate.getTime();

  if (dueTime < todayStart) {
    return 'overdue';
  }
  if (dueTime < tomorrowStart) {
    return 'due_today';
  }
  return 'upcoming';
}

export function isDueForReview(card: ReviewCard, now: Date = new Date()): boolean {
  const bucket = getReviewBucket(card, now);
  return bucket === 'overdue' || bucket === 'due_today';
}

/**
 * FSRS-inspired adaptive spaced repetition scheduler.
 * Adjusts stability, difficulty, reps, lapses, and next due date based on rating and elapsed time.
 */
export function scheduleReview(
  card: ReviewCard,
  rating: ReviewRating,
  now: Date = new Date()
): { nextCard: ReviewCard; intervalDays: number } {
  const lastReview = card.lastReviewAt ? new Date(card.lastReviewAt) : now;
  const elapsedDays = Math.max(0, (now.getTime() - lastReview.getTime()) / MS_PER_DAY);

  let difficulty = card.difficulty;
  let stability = Math.max(0.5, card.stability);
  let reps = card.reps;
  let lapses = card.lapses;
  let state = card.state;

  // Difficulty update (bounded 1..10)
  const ratingDelta: Record<ReviewRating, number> = {
    again: 1.4,
    hard: 0.55,
    good: -0.15,
    easy: -0.6,
  };
  difficulty = Math.min(10, Math.max(1, Number((difficulty + ratingDelta[rating]).toFixed(2))));

  let intervalDays = 1;

  if (rating === 'again') {
    lapses += 1;
    reps = 0;
    state = 'relearning';
    stability = Math.max(0.5, Number((stability * 0.4).toFixed(2)));
    intervalDays = 1;
  } else {
    reps += 1;
    const elapsedBonus = Math.min(1.35, 1 + elapsedDays / Math.max(1, stability * 4));
    const difficultyFactor = Math.max(0.6, 1.35 - difficulty * 0.06);

    if (reps === 1) {
      intervalDays = rating === 'hard' ? 1 : rating === 'good' ? 3 : 5;
      stability = intervalDays;
      state = 'learning';
    } else if (reps === 2) {
      intervalDays = rating === 'hard' ? 3 : rating === 'good' ? 7 : 12;
      stability = intervalDays;
      state = 'review';
    } else {
      const multiplier =
        rating === 'hard'
          ? 1.2 * difficultyFactor
          : rating === 'good'
            ? 2.1 * difficultyFactor * elapsedBonus
            : 2.8 * difficultyFactor * elapsedBonus;

      stability = Math.max(1, Number((stability * multiplier).toFixed(2)));
      intervalDays = Math.min(180, Math.max(2, Math.round(stability)));
      state = 'review';
    }
  }

  const nextDue = new Date(now.getTime() + intervalDays * MS_PER_DAY);
  return {
    nextCard: {
      dueAt: nextDue.toISOString(),
      stability,
      difficulty,
      reps,
      lapses,
      state,
      lastReviewAt: now.toISOString(),
    },
    intervalDays,
  };
}

/**
 * Spec §5.6: "Do not mark an item as mastered solely because the learner selected 'Easy'.
 * Require evidence from attempts over time and, where appropriate, a transfer question."
 */
export function evaluateRecordStatus(record: ErrorRecord, now: Date = new Date()): ErrorStatus {
  const successfulReviews = record.reviewLogs.filter(
    (log) => log.outcome === 'correct' && (log.rating === 'good' || log.rating === 'easy')
  ).length;

  const hasSuccessfulExercise = record.exerciseAttempts.some(
    (att) => att.outcome === 'correct' && att.score >= 80
  );

  const hasTransferOrHardExercise = record.exerciseAttempts.some((att) => {
    const ex = record.analysis?.similarExercises.find((item) => item.id === att.exerciseId);
    const isTransfer =
      ex?.difficulty === 'near_transfer' ||
      ex?.difficulty === 'variation' ||
      ex?.difficulty === 'mixed_application' ||
      ex?.difficulty === 'challenge';
    return Boolean(isTransfer && att.outcome === 'correct' && att.score >= 80);
  });

  const hasEvidenceForMastery =
    successfulReviews >= 2 &&
    record.reviewCard.reps >= 2 &&
    (hasTransferOrHardExercise || hasSuccessfulExercise);

  if (hasEvidenceForMastery) {
    return isDueForReview(record.reviewCard, now) ? 'due' : 'mastered';
  }

  if (isDueForReview(record.reviewCard, now)) {
    return 'due';
  }

  if (
    record.status === 'new' &&
    record.reviewLogs.length === 0 &&
    !record.analysis &&
    record.exerciseAttempts.length === 0
  ) {
    return 'new';
  }

  return 'learning';
}
