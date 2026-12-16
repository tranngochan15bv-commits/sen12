export type ErrorStatus = 'new' | 'learning' | 'due' | 'mastered';

export type ErrorCategory =
  | 'conceptual'
  | 'missing_prerequisite'
  | 'misread_condition'
  | 'calculation_slip'
  | 'strategy_choice'
  | 'other';

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export type ExplanationDepth = 'quick' | 'detailed' | 'deep';

export type ThinkingLevel = 'low' | 'medium' | 'high';

export type ReviewRating = 'again' | 'hard' | 'good' | 'easy';

export type ExerciseDifficulty =
  | 'foundation'
  | 'near_transfer'
  | 'variation'
  | 'mixed_application'
  | 'challenge';

export type AttachmentKind = 'question' | 'attempt' | 'correction' | 'review_attempt';

export interface Attachment {
  id: string;
  kind: AttachmentKind;
  dataUrl: string;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
  createdAt: string;
}

export interface FirstIncorrectStep {
  stepReference: string;
  learnerWork: string;
  issue: string;
  confidence: ConfidenceLevel;
}

export interface ErrorDiagnosis {
  category: ErrorCategory;
  rootCause: string;
  evidence: string[];
  hypothesesToConfirm: string[];
}

export interface DeepExplanation {
  intuition: string;
  formalExplanation: string;
  whyItWorks: string;
  conditions: string[];
  counterexamples: string[];
  relatedConcepts: string[];
}

export interface SolutionStep {
  stepNumber: number;
  expression: string;
  purpose: string;
  justification: string;
  isKeyDecision?: boolean;
}

export interface CorrectSolution {
  steps: SolutionStep[];
  verification: string;
}

export interface ThinkingPath {
  questionsToAsk: string[];
  decisionSteps: string[];
  strategySelectionReason: string;
}

export interface SolutionMethod {
  name: string;
  type: 'standard' | 'fast' | 'alternative';
  recognitionSignals: string[];
  coreIdea: string;
  steps: string[];
  validityReason: string;
  conditions: string[];
  limitations: string[];
  commonTraps: string[];
  efficiency: string;
}

export interface MethodComparisonRow {
  method: string;
  bestUseCase: string;
  mainAdvantage: string;
  limitation: string;
  watchOutFor: string;
}

export interface SimilarExercise {
  id: string;
  difficulty: ExerciseDifficulty;
  prompt: string;
  learningObjective: string;
  skillTested: string;
  expectedAnswerFormat: string;
  answerKey: string;
  rubric: string[];
}

export interface UnderstandingCheck {
  id: string;
  question: string;
  hint: string;
  expectedIdea: string;
}

export interface AiAnalysis {
  schemaVersion: string;
  provider: 'gemini';
  model: string;
  createdAt: string;
  questionSummary: string;
  subject: string;
  topic: string;
  firstIncorrectStep: FirstIncorrectStep;
  errorDiagnosis: ErrorDiagnosis;
  prerequisites: string[];
  deepExplanation: DeepExplanation;
  correctSolution: CorrectSolution;
  thinkingPath: ThinkingPath;
  methods: SolutionMethod[];
  methodComparison: MethodComparisonRow[];
  similarExercises: SimilarExercise[];
  understandingChecks: UnderstandingCheck[];
  reviewRecommendation: {
    initialIntervalDays: number;
    reason: string;
  };
  uncertainties: string[];
  verificationNotes: string[];
  reportedIncorrect?: boolean;
  reportReason?: string;
}

export interface MarkingResult {
  transcribedWork: string;
  firstIncorrectStep: string;
  errorType: 'none' | 'conceptual' | 'arithmetic' | 'condition' | 'incomplete' | 'unclear_image';
  isCorrect: boolean;
  score: number;
  outcome: 'correct' | 'partial' | 'incorrect';
  stepFeedback: Array<{
    step: string;
    status: 'correct' | 'warning' | 'incorrect';
    comment: string;
  }>;
  comparisonWithOriginalError: string;
  repairGuidance: string;
  suggestedRating: ReviewRating;
  needsClearerImage?: boolean;
}

export interface ExerciseAttempt {
  id: string;
  exerciseId: string;
  submittedText: string;
  attachmentDataUrl?: string;
  marking?: MarkingResult;
  score: number;
  outcome: 'correct' | 'partial' | 'incorrect';
  submittedAt: string;
}

export interface ReviewCard {
  dueAt: string;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  state: 'new' | 'learning' | 'review' | 'relearning';
  lastReviewAt?: string;
}

export interface ReviewLog {
  id: string;
  rating: ReviewRating;
  outcome: 'correct' | 'partial' | 'incorrect';
  feedback: string;
  submittedText?: string;
  marking?: MarkingResult;
  reflectionNote?: string;
  reviewedAt: string;
}

export interface UnderstandingCheckResponse {
  checkId: string;
  userAnswer: string;
  isClear?: boolean;
  feedback?: string;
  answeredAt: string;
}

export interface ErrorRecord {
  id: string;
  title: string;
  subject: string;
  topic: string;
  promptText: string;
  ocrText: string;
  learnerAttemptText: string;
  teacherCorrectionText: string;
  learnerReflection: string;
  tags: string[];
  status: ErrorStatus;
  errorCategory: ErrorCategory;
  rootCause: string;
  firstIncorrectStepSummary: string;
  reoccurrenceCount: number;
  hasReadExplanation: boolean;
  attachments: Attachment[];
  analysis?: AiAnalysis;
  exerciseAttempts: ExerciseAttempt[];
  understandingResponses: UnderstandingCheckResponse[];
  reviewCard: ReviewCard;
  reviewLogs: ReviewLog[];
  confirmedHypotheses: string[];
  archived: boolean;
  originalAttemptDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface MethodLibraryItem {
  id: string;
  title: string;
  subject: string;
  topic: string;
  recognitionSignals: string[];
  coreIdea: string;
  conditions: string[];
  limitations: string[];
  commonTraps: string[];
  steps: string[];
  linkedErrorIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface SubjectConfig {
  id: string;
  name: string;
  topics: string[];
}

export type GeminiModelId = 'gemini-3.5-flash-lite' | 'gemini-4-hydrogen';

export interface UserSettings {
  displayName: string;
  timezone: string;
  subjects: SubjectConfig[];
  preferredDepth: ExplanationDepth;
  thinkingLevel: ThinkingLevel;
  preferredModel?: GeminiModelId;
  reminderTime: string;
  remindersEnabled: boolean;
  browserNotifications: boolean;
  dismissedCrossInsights: string[];
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  createdAt: string;
}

export interface AiUsageLogEntry {
  id: number;
  endpoint: string;
  model: string;
  status: string;
  latencyMs: number;
  errorCode: string | null;
  createdAt: string;
}

export interface AiUsageSummary {
  usedToday: number;
  dailyLimit: number;
  usedLastMinute: number;
  minuteLimit: number;
  remainingToday: number;
  primaryModel: GeminiModelId;
  recentLogs: AiUsageLogEntry[];
}

export type NavSection =
  | 'dashboard'
  | 'notebook'
  | 'add'
  | 'detail'
  | 'thinking-lab'
  | 'review'
  | 'progress'
  | 'settings';

