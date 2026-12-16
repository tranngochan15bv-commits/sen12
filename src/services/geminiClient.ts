import type {
  AiAnalysis,
  AiUsageSummary,
  ExplanationDepth,
  GeminiModelId,
  MarkingResult,
  ThinkingLevel,
} from '../types/sen';
import { apiRequest } from './apiClient';
import { auth } from './firebase';
import { resolveImagePayloadsForGemini } from './firestoreNotebook';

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

export async function fetchGeminiUsage(preferredModel?: GeminiModelId): Promise<AiUsageSummary> {
  const qs = preferredModel ? `?model=${encodeURIComponent(preferredModel)}` : '';
  return apiRequest<AiUsageSummary>(`/api/gemini/usage${qs}`);
}

export async function suggestMetadata(
  payload: {
    promptText: string;
    learnerAttemptText?: string;
    availableSubjects: string[];
    images?: ApiImagePayload[];
    preferredModel?: GeminiModelId;
  },
  options?: { signal?: AbortSignal }
): Promise<SuggestedMetadata> {
  const resolvedImages = await resolveImagePayloadsForGemini(
    auth.currentUser?.uid,
    payload.images
  );
  return apiRequest<SuggestedMetadata>('/api/gemini/suggest-metadata', {
    method: 'POST',
    body: JSON.stringify({ ...payload, images: resolvedImages }),
    signal: options?.signal,
  });
}

export async function analyzeMistake(
  payload: {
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
  },
  options?: { signal?: AbortSignal }
): Promise<AiAnalysis> {
  const resolvedImages = await resolveImagePayloadsForGemini(
    auth.currentUser?.uid,
    payload.images
  );
  return apiRequest<AiAnalysis>('/api/gemini/analyze', {
    method: 'POST',
    body: JSON.stringify({ ...payload, images: resolvedImages }),
    signal: options?.signal,
  });
}

export async function markAttempt(
  payload: {
    questionPrompt: string;
    expectedAnswerKey?: string;
    rubric?: string[];
    originalErrorSummary?: string;
    submittedText: string;
    images?: ApiImagePayload[];
    preferredModel?: GeminiModelId;
  },
  options?: { signal?: AbortSignal }
): Promise<MarkingResult> {
  const resolvedImages = await resolveImagePayloadsForGemini(
    auth.currentUser?.uid,
    payload.images
  );
  return apiRequest<MarkingResult>('/api/gemini/mark-attempt', {
    method: 'POST',
    body: JSON.stringify({ ...payload, images: resolvedImages }),
    signal: options?.signal,
  });
}

export async function checkUnderstanding(
  payload: {
    question: string;
    expectedIdea: string;
    userAnswer: string;
    preferredModel?: GeminiModelId;
  },
  options?: { signal?: AbortSignal }
): Promise<{ isClear: boolean; feedback: string }> {
  return apiRequest<{ isClear: boolean; feedback: string }>(
    '/api/gemini/check-understanding',
    {
      method: 'POST',
      body: JSON.stringify(payload),
      signal: options?.signal,
    }
  );
}
