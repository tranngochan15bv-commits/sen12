import { DEFAULT_SETTINGS } from '../data/seedData.ts';
import type {
  AiAnalysis,
  Attachment,
  AttachmentKind,
  ErrorCategory,
  ErrorRecord,
  ErrorStatus,
  ExerciseAttempt,
  MethodLibraryItem,
  ReviewCard,
  ReviewLog,
  SubjectConfig,
  UnderstandingCheckResponse,
  UserSettings,
} from '../types/sen.ts';

const VALID_CATEGORIES = new Set<ErrorCategory>([
  'conceptual',
  'missing_prerequisite',
  'misread_condition',
  'calculation_slip',
  'strategy_choice',
  'other',
]);

const VALID_STATUSES = new Set<ErrorStatus>(['new', 'learning', 'due', 'mastered']);
const VALID_ATTACHMENT_KINDS = new Set<AttachmentKind>([
  'question',
  'attempt',
  'correction',
  'review_attempt',
]);

function isRecordObj(val: unknown): val is Record<string, unknown> {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val));
}

export function sanitizeDocId(raw: unknown, prefix = 'doc'): string {
  const str = typeof raw === 'string' ? raw.trim() : '';
  const cleaned = str.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  if (cleaned.length >= 1) return cleaned;
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function asString(val: unknown, fallback = '', maxLen = 40_000): string {
  if (typeof val !== 'string') return fallback;
  return val.length > maxLen ? val.slice(0, maxLen) : val;
}

function asStringArray(val: unknown, maxItems = 50, maxLen = 1000): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((item): item is string => typeof item === 'string')
    .slice(0, maxItems)
    .map((s) => (s.length > maxLen ? s.slice(0, maxLen) : s));
}

function asIsoDate(val: unknown, fallbackIso: string): string {
  if (typeof val !== 'string' || !val.trim()) return fallbackIso;
  const ms = Date.parse(val);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : fallbackIso;
}

export function sanitizeUserSettings(input: unknown, fallbackDisplayName = 'Học sinh'): UserSettings {
  const obj = isRecordObj(input) ? input : {};
  const displayName =
    typeof obj.displayName === 'string' && obj.displayName.trim()
      ? obj.displayName.trim().slice(0, 80)
      : fallbackDisplayName;

  const timezone =
    typeof obj.timezone === 'string' && obj.timezone.trim()
      ? obj.timezone.trim().slice(0, 64)
      : DEFAULT_SETTINGS.timezone;

  const rawSubjects = Array.isArray(obj.subjects) ? obj.subjects : [];
  const subjects: SubjectConfig[] = rawSubjects
    .filter((s): s is Record<string, unknown> => isRecordObj(s) && typeof s.name === 'string' && s.name.trim().length > 0)
    .slice(0, 40)
    .map((s, idx) => ({
      id: typeof s.id === 'string' && s.id.trim() ? s.id.trim().slice(0, 64) : `subj-${idx + 1}`,
      name: String(s.name).trim().slice(0, 80),
      topics: asStringArray(s.topics, 100, 120),
    }));

  const preferredDepth =
    obj.preferredDepth === 'quick' || obj.preferredDepth === 'detailed' || obj.preferredDepth === 'deep'
      ? obj.preferredDepth
      : DEFAULT_SETTINGS.preferredDepth;

  const thinkingLevel =
    obj.thinkingLevel === 'low' || obj.thinkingLevel === 'medium' || obj.thinkingLevel === 'high'
      ? obj.thinkingLevel
      : DEFAULT_SETTINGS.thinkingLevel;

  const preferredModel =
    obj.preferredModel === 'gemini-4-hydrogen' || obj.preferredModel === 'gemini-3.5-flash-lite'
      ? obj.preferredModel
      : DEFAULT_SETTINGS.preferredModel;

  const reminderTime =
    typeof obj.reminderTime === 'string' && /^\d{2}:\d{2}$/.test(obj.reminderTime)
      ? obj.reminderTime
      : DEFAULT_SETTINGS.reminderTime;

  return {
    displayName,
    timezone,
    subjects: subjects.length > 0 ? subjects : DEFAULT_SETTINGS.subjects.map((s) => ({ ...s, topics: [...s.topics] })),
    preferredDepth,
    thinkingLevel,
    preferredModel,
    reminderTime,
    remindersEnabled:
      typeof obj.remindersEnabled === 'boolean' ? obj.remindersEnabled : DEFAULT_SETTINGS.remindersEnabled,
    browserNotifications:
      typeof obj.browserNotifications === 'boolean' ? obj.browserNotifications : false,
    dismissedCrossInsights: asStringArray(obj.dismissedCrossInsights, 200, 160),
  };
}

function sanitizeReviewCard(input: unknown, fallbackIso: string): ReviewCard {
  const obj = isRecordObj(input) ? input : {};
  const stability = typeof obj.stability === 'number' && Number.isFinite(obj.stability) && obj.stability >= 0.1
    ? Math.min(3650, obj.stability)
    : 1;
  const difficulty = typeof obj.difficulty === 'number' && Number.isFinite(obj.difficulty)
    ? Math.min(10, Math.max(1, obj.difficulty))
    : 5;
  const reps = typeof obj.reps === 'number' && Number.isInteger(obj.reps) && obj.reps >= 0 ? obj.reps : 0;
  const lapses = typeof obj.lapses === 'number' && Number.isInteger(obj.lapses) && obj.lapses >= 0 ? obj.lapses : 0;
  const state =
    obj.state === 'new' || obj.state === 'learning' || obj.state === 'review' || obj.state === 'relearning'
      ? obj.state
      : 'new';

  return {
    dueAt: asIsoDate(obj.dueAt, fallbackIso),
    stability,
    difficulty,
    reps,
    lapses,
    state,
    lastReviewAt: obj.lastReviewAt ? asIsoDate(obj.lastReviewAt, fallbackIso) : undefined,
  };
}

function sanitizeAttachments(input: unknown, fallbackIso: string): Attachment[] {
  if (!Array.isArray(input)) return [];
  const result: Attachment[] = [];
  for (const item of input.slice(0, 20)) {
    if (!isRecordObj(item)) continue;
    const dataUrl = typeof item.dataUrl === 'string' ? item.dataUrl : '';
    const isSafeUrl =
      dataUrl.startsWith('data:image/') ||
      dataUrl.startsWith('firestore://') ||
      dataUrl.startsWith('/api/notebook/attachments/');
    if (!dataUrl || !isSafeUrl) continue;
    const id = sanitizeDocId(item.id, 'att');
    const kind = VALID_ATTACHMENT_KINDS.has(item.kind as AttachmentKind)
      ? (item.kind as AttachmentKind)
      : 'attempt';
    result.push({
      id,
      kind,
      dataUrl,
      mimeType: asString(item.mimeType, 'image/jpeg', 64),
      fileName: asString(item.fileName, 'image.jpg', 180) || 'image.jpg',
      sizeBytes: typeof item.sizeBytes === 'number' && Number.isFinite(item.sizeBytes) ? Math.max(0, Math.round(item.sizeBytes)) : 0,
      createdAt: asIsoDate(item.createdAt, fallbackIso),
    });
  }
  return result;
}

function sanitizeAnalysis(input: unknown, fallbackSubject: string, fallbackTopic: string, fallbackIso: string): AiAnalysis | undefined {
  if (!isRecordObj(input)) return undefined;
  const fis = isRecordObj(input.firstIncorrectStep) ? input.firstIncorrectStep : {};
  const ed = isRecordObj(input.errorDiagnosis) ? input.errorDiagnosis : {};
  const de = isRecordObj(input.deepExplanation) ? input.deepExplanation : {};
  const cs = isRecordObj(input.correctSolution) ? input.correctSolution : {};
  const tp = isRecordObj(input.thinkingPath) ? input.thinkingPath : {};
  const rr = isRecordObj(input.reviewRecommendation) ? input.reviewRecommendation : {};

  const steps = Array.isArray(cs.steps)
    ? cs.steps
        .filter((s): s is Record<string, unknown> => isRecordObj(s))
        .map((s, idx) => ({
          stepNumber: typeof s.stepNumber === 'number' && Number.isFinite(s.stepNumber) ? s.stepNumber : idx + 1,
          expression: asString(s.expression, '', 4000),
          purpose: asString(s.purpose, '', 2000),
          justification: asString(s.justification, '', 2000),
          isKeyDecision: Boolean(s.isKeyDecision),
        }))
    : [];

  const methods = Array.isArray(input.methods)
    ? input.methods
        .filter((m): m is Record<string, unknown> => isRecordObj(m))
        .map((m) => ({
          name: asString(m.name, 'Phương pháp chuẩn', 300),
          type: (m.type === 'fast' || m.type === 'alternative' ? m.type : 'standard') as 'standard' | 'fast' | 'alternative',
          recognitionSignals: asStringArray(m.recognitionSignals, 20, 500),
          coreIdea: asString(m.coreIdea, '', 3000),
          steps: asStringArray(m.steps, 30, 1500),
          validityReason: asString(m.validityReason, '', 2000),
          conditions: asStringArray(m.conditions, 20, 500),
          limitations: asStringArray(m.limitations, 20, 500),
          commonTraps: asStringArray(m.commonTraps, 20, 500),
          efficiency: asString(m.efficiency, '', 500),
        }))
    : [];

  const methodComparison = Array.isArray(input.methodComparison)
    ? input.methodComparison
        .filter((r): r is Record<string, unknown> => isRecordObj(r))
        .map((r) => ({
          method: asString(r.method, '', 300),
          bestUseCase: asString(r.bestUseCase, '', 600),
          mainAdvantage: asString(r.mainAdvantage, '', 600),
          limitation: asString(r.limitation, '', 600),
          watchOutFor: asString(r.watchOutFor, '', 600),
        }))
    : [];

  const similarExercises = Array.isArray(input.similarExercises)
    ? input.similarExercises
        .filter((ex): ex is Record<string, unknown> => isRecordObj(ex))
        .map((ex, idx) => ({
          id: asString(ex.id, `ex-${idx + 1}`, 100),
          difficulty: (
            ex.difficulty === 'foundation' ||
            ex.difficulty === 'near_transfer' ||
            ex.difficulty === 'variation' ||
            ex.difficulty === 'mixed_application' ||
            ex.difficulty === 'challenge'
              ? ex.difficulty
              : 'foundation'
          ) as AiAnalysis['similarExercises'][number]['difficulty'],
          prompt: asString(ex.prompt, '', 4000),
          learningObjective: asString(ex.learningObjective, '', 1000),
          skillTested: asString(ex.skillTested, '', 1000),
          expectedAnswerFormat: asString(ex.expectedAnswerFormat, '', 500),
          answerKey: asString(ex.answerKey, '', 4000),
          rubric: asStringArray(ex.rubric, 15, 500),
        }))
    : [];

  const understandingChecks = Array.isArray(input.understandingChecks)
    ? input.understandingChecks
        .filter((uc): uc is Record<string, unknown> => isRecordObj(uc))
        .map((uc, idx) => ({
          id: asString(uc.id, `uc-${idx + 1}`, 100),
          question: asString(uc.question, '', 2000),
          hint: asString(uc.hint, '', 1000),
          expectedIdea: asString(uc.expectedIdea, '', 2000),
        }))
    : [];

  const cat = VALID_CATEGORIES.has(ed.category as ErrorCategory)
    ? (ed.category as ErrorCategory)
    : 'conceptual';

  return {
    schemaVersion: asString(input.schemaVersion, '1.0', 20),
    provider: 'gemini',
    model: asString(input.model, 'gemini-3.5-flash-lite', 80),
    createdAt: asIsoDate(input.createdAt, fallbackIso),
    questionSummary: asString(input.questionSummary, '', 4000),
    subject: asString(input.subject, fallbackSubject, 100),
    topic: asString(input.topic, fallbackTopic, 160),
    firstIncorrectStep: {
      stepReference: asString(fis.stepReference, 'Chưa xác định', 400),
      learnerWork: asString(fis.learnerWork, '', 2000),
      issue: asString(fis.issue, '', 3000),
      confidence:
        fis.confidence === 'high' || fis.confidence === 'medium' || fis.confidence === 'low'
          ? fis.confidence
          : 'medium',
    },
    errorDiagnosis: {
      category: cat,
      rootCause: asString(ed.rootCause, '', 3000),
      evidence: asStringArray(ed.evidence, 20, 1000),
      hypothesesToConfirm: asStringArray(ed.hypothesesToConfirm, 20, 1000),
    },
    prerequisites: asStringArray(input.prerequisites, 20, 500),
    deepExplanation: {
      intuition: asString(de.intuition, '', 4000),
      formalExplanation: asString(de.formalExplanation, '', 6000),
      whyItWorks: asString(de.whyItWorks, '', 4000),
      conditions: asStringArray(de.conditions, 20, 800),
      counterexamples: asStringArray(de.counterexamples, 20, 1000),
      relatedConcepts: asStringArray(de.relatedConcepts, 20, 500),
    },
    correctSolution: {
      steps,
      verification: asString(cs.verification, '', 3000),
    },
    thinkingPath: {
      questionsToAsk: asStringArray(tp.questionsToAsk, 20, 800),
      decisionSteps: asStringArray(tp.decisionSteps, 20, 1000),
      strategySelectionReason: asString(tp.strategySelectionReason, '', 2000),
    },
    methods,
    methodComparison,
    similarExercises,
    understandingChecks,
    reviewRecommendation: {
      initialIntervalDays:
        typeof rr.initialIntervalDays === 'number' && Number.isFinite(rr.initialIntervalDays)
          ? Math.max(1, Math.round(rr.initialIntervalDays))
          : 1,
      reason: asString(rr.reason, '', 1000),
    },
    uncertainties: asStringArray(input.uncertainties, 20, 1000),
    verificationNotes: asStringArray(input.verificationNotes, 20, 1000),
    reportedIncorrect: typeof input.reportedIncorrect === 'boolean' ? input.reportedIncorrect : undefined,
    reportReason: typeof input.reportReason === 'string' ? input.reportReason.slice(0, 1000) : undefined,
  };
}

export function sanitizeErrorRecord(input: unknown): ErrorRecord | null {
  if (!isRecordObj(input)) return null;
  const rawId = asString(input.id, '', 120).trim();
  const title = asString(input.title, '', 300).trim();
  const subject = asString(input.subject, '', 100).trim();
  if (!rawId || !title || !subject) return null;
  const id = sanitizeDocId(rawId, 'err');

  const nowIso = new Date().toISOString();
  const createdAt = asIsoDate(input.createdAt, nowIso);
  const updatedAt = asIsoDate(input.updatedAt, createdAt);
  const topic = asString(input.topic, 'Chưa phân loại', 160).trim() || 'Chưa phân loại';

  const exerciseAttempts: ExerciseAttempt[] = Array.isArray(input.exerciseAttempts)
    ? input.exerciseAttempts
        .filter((a): a is Record<string, unknown> => isRecordObj(a) && typeof a.id === 'string' && typeof a.exerciseId === 'string')
        .slice(0, 100)
        .map((a) => ({
          id: sanitizeDocId(a.id, 'exatt'),
          exerciseId: asString(a.exerciseId, '', 120),
          submittedText: asString(a.submittedText, '', 10_000),
          attachmentDataUrl:
            typeof a.attachmentDataUrl === 'string' &&
            (a.attachmentDataUrl.startsWith('data:image/') ||
              a.attachmentDataUrl.startsWith('firestore://') ||
              a.attachmentDataUrl.startsWith('/api/notebook/attachments/'))
              ? a.attachmentDataUrl
              : undefined,
          marking: isRecordObj(a.marking) ? (a.marking as unknown as ExerciseAttempt['marking']) : undefined,
          score: typeof a.score === 'number' && Number.isFinite(a.score) ? Math.max(0, Math.min(100, Math.round(a.score))) : 0,
          outcome: a.outcome === 'correct' || a.outcome === 'partial' ? a.outcome : 'incorrect',
          submittedAt: asIsoDate(a.submittedAt, nowIso),
        }))
    : [];

  const understandingResponses: UnderstandingCheckResponse[] = Array.isArray(input.understandingResponses)
    ? input.understandingResponses
        .filter((r): r is Record<string, unknown> => isRecordObj(r) && typeof r.checkId === 'string')
        .slice(0, 50)
        .map((r) => ({
          checkId: asString(r.checkId, '', 120),
          userAnswer: asString(r.userAnswer, '', 4000),
          isClear: typeof r.isClear === 'boolean' ? r.isClear : undefined,
          feedback: typeof r.feedback === 'string' ? r.feedback.slice(0, 4000) : undefined,
          answeredAt: asIsoDate(r.answeredAt, nowIso),
        }))
    : [];

  const reviewLogs: ReviewLog[] = Array.isArray(input.reviewLogs)
    ? input.reviewLogs
        .filter((l): l is Record<string, unknown> => isRecordObj(l) && typeof l.id === 'string')
        .slice(0, 200)
        .map((l) => ({
          id: asString(l.id, '', 120),
          rating: l.rating === 'again' || l.rating === 'hard' || l.rating === 'easy' ? l.rating : 'good',
          outcome: l.outcome === 'correct' || l.outcome === 'partial' ? l.outcome : 'incorrect',
          feedback: asString(l.feedback, '', 4000),
          submittedText: typeof l.submittedText === 'string' ? l.submittedText.slice(0, 10_000) : undefined,
          marking: isRecordObj(l.marking) ? (l.marking as unknown as ReviewLog['marking']) : undefined,
          reflectionNote: typeof l.reflectionNote === 'string' ? l.reflectionNote.slice(0, 2000) : undefined,
          reviewedAt: asIsoDate(l.reviewedAt, nowIso),
        }))
    : [];

  return {
    id,
    title,
    subject,
    topic,
    promptText: asString(input.promptText, '', 20_000),
    ocrText: asString(input.ocrText, '', 20_000),
    learnerAttemptText: asString(input.learnerAttemptText, '', 20_000),
    teacherCorrectionText: asString(input.teacherCorrectionText, '', 20_000),
    learnerReflection: asString(input.learnerReflection, '', 4000),
    tags: asStringArray(input.tags, 30, 80),
    status: VALID_STATUSES.has(input.status as ErrorStatus) ? (input.status as ErrorStatus) : 'new',
    errorCategory: VALID_CATEGORIES.has(input.errorCategory as ErrorCategory)
      ? (input.errorCategory as ErrorCategory)
      : 'conceptual',
    rootCause: asString(input.rootCause, 'Đang chờ phân tích với Gemini AI', 2000),
    firstIncorrectStepSummary: asString(input.firstIncorrectStepSummary, 'Chưa xác định', 2000),
    reoccurrenceCount:
      typeof input.reoccurrenceCount === 'number' && Number.isFinite(input.reoccurrenceCount) && input.reoccurrenceCount >= 1
        ? Math.round(input.reoccurrenceCount)
        : 1,
    hasReadExplanation: Boolean(input.hasReadExplanation),
    attachments: sanitizeAttachments(input.attachments, createdAt),
    analysis: sanitizeAnalysis(input.analysis, subject, topic, createdAt),
    exerciseAttempts,
    understandingResponses,
    reviewCard: sanitizeReviewCard(input.reviewCard, createdAt),
    reviewLogs,
    confirmedHypotheses: asStringArray(input.confirmedHypotheses, 30, 1000),
    archived: Boolean(input.archived),
    originalAttemptDate:
      typeof input.originalAttemptDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.originalAttemptDate)
        ? input.originalAttemptDate
        : createdAt.slice(0, 10),
    createdAt,
    updatedAt,
  };
}

export function sanitizeMethodItem(input: unknown): MethodLibraryItem | null {
  if (!isRecordObj(input)) return null;
  const rawId = asString(input.id, '', 120).trim();
  const title = asString(input.title, '', 300).trim();
  const subject = asString(input.subject, '', 100).trim();
  if (!rawId || !title || !subject) return null;
  const id = sanitizeDocId(rawId, 'meth');

  const nowIso = new Date().toISOString();
  const createdAt = asIsoDate(input.createdAt, nowIso);
  const updatedAt = asIsoDate(input.updatedAt, createdAt);

  return {
    id,
    title,
    subject,
    topic: asString(input.topic, 'Tổng quát', 160).trim() || 'Tổng quát',
    recognitionSignals: asStringArray(input.recognitionSignals, 30, 500),
    coreIdea: asString(input.coreIdea, '', 3000),
    conditions: asStringArray(input.conditions, 30, 500),
    limitations: asStringArray(input.limitations, 30, 500),
    commonTraps: asStringArray(input.commonTraps, 30, 500),
    steps: asStringArray(input.steps, 40, 1500),
    linkedErrorIds: asStringArray(input.linkedErrorIds, 100, 120),
    createdAt,
    updatedAt,
  };
}

export function validateStrictBackupPayload(data: unknown):
  | {
      valid: true;
      records: ErrorRecord[];
      methods: MethodLibraryItem[];
      settings: UserSettings;
    }
  | { valid: false; error: string } {
  if (!isRecordObj(data)) {
    return { valid: false, error: 'Tệp sao lưu không đúng định dạng đối tượng JSON.' };
  }
  if (!Array.isArray(data.records) || !Array.isArray(data.methods) || !isRecordObj(data.settings)) {
    return {
      valid: false,
      error: 'Tệp sao lưu thiếu cấu trúc records, methods hoặc settings hợp lệ của SEN.',
    };
  }

  const rawSettings = data.settings;
  if (typeof rawSettings.displayName !== 'string' || !rawSettings.displayName.trim()) {
    return { valid: false, error: 'Trường settings.displayName không hợp lệ hoặc bị trống.' };
  }
  if (!Array.isArray(rawSettings.subjects) || rawSettings.subjects.length === 0) {
    return { valid: false, error: 'Trường settings.subjects phải là danh sách môn học hợp lệ.' };
  }
  for (let i = 0; i < rawSettings.subjects.length; i += 1) {
    const subj = rawSettings.subjects[i];
    if (!isRecordObj(subj) || typeof subj.name !== 'string' || !subj.name.trim() || !Array.isArray(subj.topics)) {
      return {
        valid: false,
        error: `Cấu hình môn học thứ ${i + 1} trong settings.subjects bị lỗi cấu trúc.`,
      };
    }
  }

  const records: ErrorRecord[] = [];
  for (let i = 0; i < data.records.length; i += 1) {
    const raw = data.records[i];
    if (!isRecordObj(raw)) {
      return { valid: false, error: `Bản ghi lỗi sai thứ ${i + 1} không phải đối tượng hợp lệ.` };
    }
    if (typeof raw.id !== 'string' || !raw.id.trim() || typeof raw.title !== 'string' || !raw.title.trim()) {
      return { valid: false, error: `Bản ghi thứ ${i + 1} thiếu mã (id) hoặc tiêu đề (title).` };
    }
    if (typeof raw.subject !== 'string' || !raw.subject.trim()) {
      return { valid: false, error: `Bản ghi "${raw.title}" thiếu môn học (subject).` };
    }
    if (!isRecordObj(raw.reviewCard) || typeof raw.reviewCard.dueAt !== 'string' || Number.isNaN(Date.parse(raw.reviewCard.dueAt))) {
      return { valid: false, error: `Bản ghi "${raw.title}" có lịch ôn tập (reviewCard.dueAt) bị hỏng.` };
    }
    if (!Array.isArray(raw.tags) || !Array.isArray(raw.reviewLogs) || !Array.isArray(raw.exerciseAttempts)) {
      return { valid: false, error: `Bản ghi "${raw.title}" thiếu mảng tags, reviewLogs hoặc exerciseAttempts.` };
    }
    const sanitized = sanitizeErrorRecord(raw);
    if (!sanitized) {
      return { valid: false, error: `Bản ghi "${raw.title}" chứa dữ liệu không hợp lệ.` };
    }
    records.push(sanitized);
  }

  const methods: MethodLibraryItem[] = [];
  for (let i = 0; i < data.methods.length; i += 1) {
    const raw = data.methods[i];
    if (!isRecordObj(raw) || typeof raw.id !== 'string' || !raw.id.trim() || typeof raw.title !== 'string' || !raw.title.trim()) {
      return { valid: false, error: `Phương pháp thứ ${i + 1} thiếu mã (id) hoặc tên phương pháp.` };
    }
    if (typeof raw.subject !== 'string' || !raw.subject.trim()) {
      return { valid: false, error: `Phương pháp "${raw.title}" thiếu môn học (subject).` };
    }
    const sanitized = sanitizeMethodItem(raw);
    if (!sanitized) {
      return { valid: false, error: `Phương pháp "${raw.title}" không hợp lệ.` };
    }
    methods.push(sanitized);
  }

  return {
    valid: true,
    records,
    methods,
    settings: sanitizeUserSettings(rawSettings),
  };
}
