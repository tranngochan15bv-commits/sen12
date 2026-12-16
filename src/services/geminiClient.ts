import type {
  AiAnalysis,
  AiUsageSummary,
  ExplanationDepth,
  GeminiModelId,
  MarkingResult,
  ThinkingLevel,
} from '../types/sen';
import { apiRequest } from './apiClient';

interface ApiImagePayload {
  dataUrl: string;
  label?: string;
}

export interface SuggestedMetadata {
  title: string;
  subject: string;
  topic: string;
  extractedPromptText: string;
  extractedAttemptText: string;
  ocrConfidenceNote: string;
}

export async function fetchGeminiUsage(): Promise<AiUsageSummary> {
  return apiRequest<AiUsageSummary>('/api/gemini/usage');
}

export async function suggestMetadata(payload: {
  promptText: string;
  learnerAttemptText?: string;
  availableSubjects: string[];
  images?: ApiImagePayload[];
  preferredModel?: GeminiModelId;
}): Promise<SuggestedMetadata> {
  return apiRequest<SuggestedMetadata>('/api/gemini/suggest-metadata', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function analyzeMistake(payload: {
  recordId?: string;
  force?: boolean;
  title: string;
  subject: string;
  topic: string;
  promptText: string;
  ocrText?: string;
  learnerAttemptText: string;
  teacherCorrectionText?: string;
  learnerReflection?: string;
  depth: ExplanationDepth;
  thinkingLevel: ThinkingLevel;
  preferredModel?: GeminiModelId;
  images?: ApiImagePayload[];
}): Promise<AiAnalysis> {
  return apiRequest<AiAnalysis>('/api/gemini/analyze', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function markAttempt(payload: {
  questionPrompt: string;
  expectedAnswerKey?: string;
  rubric?: string[];
  originalErrorSummary?: string;
  submittedText: string;
  images?: ApiImagePayload[];
  preferredModel?: GeminiModelId;
}): Promise<MarkingResult> {
  return apiRequest<MarkingResult>('/api/gemini/mark-attempt', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function checkUnderstanding(payload: {
  question: string;
  expectedIdea: string;
  userAnswer: string;
  preferredModel?: GeminiModelId;
}): Promise<{ isClear: boolean; feedback: string }> {
  return apiRequest<{ isClear: boolean; feedback: string }>(
    '/api/gemini/check-understanding',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}
