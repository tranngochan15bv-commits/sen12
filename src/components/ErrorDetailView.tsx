import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  BookmarkPlus,
  CheckCircle2,
  Eye,
  EyeOff,
  Flag,
  ImagePlus,
  Info,
  Loader2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AiAnalysis,
  ErrorRecord,
  ExplanationDepth,
  GeminiModelId,
  MethodLibraryItem,
  SimilarExercise,
  SolutionMethod,
  ThinkingLevel,
} from '../types/sen';
import { auth } from '../services/firebase';
import { uploadAttachmentToFirestore } from '../services/firestoreNotebook';
import {
  analyzeMistake,
  checkUnderstanding,
  markAttempt,
} from '../services/geminiClient';
import { evaluateRecordStatus } from '../utils/fsrs';
import { compressImageFile } from '../utils/imageCompression';
import { DIFFICULTY_LABELS, ERROR_CATEGORY_LABELS } from '../utils/notebookLogic';
import { AttachmentImage } from './AttachmentImage';
import { MathText } from './MathText';
import { StatusIndicator } from './StatusIndicator';

type DetailTab = 'original' | 'diagnosis' | 'solution' | 'methods' | 'practice' | 'history';

interface ErrorDetailViewProps {
  record: ErrorRecord;
  preferredDepth: ExplanationDepth;
  thinkingLevel: ThinkingLevel;
  preferredModel?: GeminiModelId;
  autoTriggerAnalysis?: boolean;
  onClearAutoTrigger?: () => void;
  onAiUsed?: () => void;
  onBack: () => void;
  onUpdateRecord: (
    recordIdOrUpdated: string | ErrorRecord,
    updater?: (latest: ErrorRecord) => ErrorRecord
  ) => Promise<void>;
  onDeleteAttachment?: (recordId: string, attId: string) => Promise<void>;
  onToggleArchive: (id: string) => void;
  onSaveMethodToLibrary: (method: MethodLibraryItem) => void;
  savedMethodTitles: string[];
}

export const ErrorDetailView: React.FC<ErrorDetailViewProps> = ({
  record,
  preferredDepth,
  thinkingLevel,
  preferredModel,
  autoTriggerAnalysis,
  onClearAutoTrigger,
  onAiUsed,
  onBack,
  onUpdateRecord,
  onDeleteAttachment,
  onToggleArchive,
  onSaveMethodToLibrary,
  savedMethodTitles,
}) => {
  const [activeTab, setActiveTab] = useState<DetailTab>(
    record.analysis ? 'diagnosis' : 'original'
  );
  const [depthView, setDepthView] = useState<ExplanationDepth>(preferredDepth);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  // OCR / Prompt edit state
  const [editingOcr, setEditingOcr] = useState(false);
  const [ocrDraft, setOcrDraft] = useState(record.ocrText || record.promptText);

  // Attachment state
  const [attachmentBusy, setAttachmentBusy] = useState(false);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);

  // Report inaccurate AI explanation
  const [showReportBox, setShowReportBox] = useState(false);
  const [reportText, setReportText] = useState(record.analysis?.reportReason || '');

  // Practice exercise state
  const [selectedExId, setSelectedExId] = useState<string>(
    record.analysis?.similarExercises[0]?.id || ''
  );
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [attemptText, setAttemptText] = useState('');
  const [attemptImageDataUrl, setAttemptImageDataUrl] = useState<string | null>(null);
  const [markingLoading, setMarkingLoading] = useState(false);
  const [markingError, setMarkingError] = useState<string | null>(null);

  // Understanding check state
  const [ucInputs, setUcInputs] = useState<Record<string, string>>({});
  const [ucLoadingId, setUcLoadingId] = useState<string | null>(null);
  const [ucError, setUcError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const analysisAbortRef = useRef<AbortController | null>(null);
  const markingAbortRef = useRef<AbortController | null>(null);
  const ucAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      analysisAbortRef.current?.abort();
      markingAbortRef.current?.abort();
      ucAbortRef.current?.abort();
    };
  }, [record.id]);

  // Auto-run analysis once if requested after saving
  useEffect(() => {
    if (autoTriggerAnalysis && !record.analysis && !analyzing) {
      onClearAutoTrigger?.();
      void runGeminiAnalysis();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoTriggerAnalysis, record.id]);

  const runGeminiAnalysis = async (forceReanalyze = false) => {
    analysisAbortRef.current?.abort();
    const controller = new AbortController();
    analysisAbortRef.current = controller;

    const targetId = record.id;
    const startedUpdatedAt = record.updatedAt;
    setAnalyzing(true);
    setAnalysisError(null);
    try {
      const result: AiAnalysis = await analyzeMistake(
        {
          recordId: targetId,
          force: forceReanalyze,
          title: record.title,
          subject: record.subject,
          topic: record.topic,
          promptText: record.promptText,
          ocrText: record.ocrText,
          learnerAttemptText: record.learnerAttemptText,
          teacherCorrectionText: record.teacherCorrectionText,
          learnerReflection: record.learnerReflection,
          depth: depthView,
          thinkingLevel,
          preferredModel,
          images: record.attachments.map((a) => ({
            dataUrl: a.dataUrl,
            label: a.kind === 'question' ? 'Đề bài' : a.kind === 'attempt' ? 'Bài làm' : 'Sửa bài',
          })),
        },
        { signal: controller.signal }
      );

      if (!mountedRef.current || controller.signal.aborted) return;

      await onUpdateRecord(targetId, (latest) => {
        const userEditedDuringRun = latest.updatedAt !== startedUpdatedAt;
        return {
          ...latest,
          subject: userEditedDuringRun ? latest.subject : result.subject || latest.subject,
          topic: userEditedDuringRun ? latest.topic : result.topic || latest.topic,
          errorCategory: userEditedDuringRun
            ? latest.errorCategory
            : result.errorDiagnosis?.category || latest.errorCategory,
          rootCause: userEditedDuringRun
            ? latest.rootCause
            : result.errorDiagnosis?.rootCause || latest.rootCause,
          firstIncorrectStepSummary: userEditedDuringRun
            ? latest.firstIncorrectStepSummary
            : result.firstIncorrectStep?.issue || latest.firstIncorrectStepSummary,
          status: latest.status === 'new' ? 'learning' : latest.status,
          hasReadExplanation: true,
          analysis: result,
          updatedAt: new Date().toISOString(),
        };
      });

      if (!mountedRef.current) return;
      if (result.similarExercises?.length > 0) {
        setSelectedExId(result.similarExercises[0].id);
      }
      setActiveTab('diagnosis');
    } catch (err) {
      if (controller.signal.aborted || !mountedRef.current) return;
      setAnalysisError((err as Error).message);
    } finally {
      if (mountedRef.current) {
        setAnalyzing(false);
        onAiUsed?.();
      }
    }
  };

  const handleSaveOcrEdit = async () => {
    await onUpdateRecord(record.id, (latest) => ({
      ...latest,
      ocrText: ocrDraft,
      promptText: ocrDraft || latest.promptText,
      updatedAt: new Date().toISOString(),
    }));
    setEditingOcr(false);
  };

  const handleConfirmHypothesis = (hyp: string) => {
    if (record.confirmedHypotheses.includes(hyp)) return;
    void onUpdateRecord(record.id, (latest) =>
      latest.confirmedHypotheses.includes(hyp)
        ? latest
        : {
            ...latest,
            confirmedHypotheses: [...latest.confirmedHypotheses, hyp],
            updatedAt: new Date().toISOString(),
          }
    );
  };

  const handleMarkExercise = async (ex: SimilarExercise) => {
    setMarkingError(null);
    if (!attemptText.trim() && !attemptImageDataUrl) {
      setMarkingError('Vui lòng nhập bài làm hoặc tải ảnh lời giải mới trước khi chấm.');
      return;
    }

    markingAbortRef.current?.abort();
    const controller = new AbortController();
    markingAbortRef.current = controller;

    setMarkingLoading(true);
    try {
      let persistedAttemptImageUrl: string | undefined;
      if (attemptImageDataUrl) {
        const uid = auth.currentUser?.uid;
        if (!uid) {
          throw new Error('Phiên đăng nhập Google không còn hợp lệ. Vui lòng đăng nhập lại.');
        }
        const uploaded = await uploadAttachmentToFirestore(uid, {
          recordId: record.id,
          kind: 'review_attempt',
          mimeType: 'image/jpeg',
          fileName: `practice-${Date.now()}.jpg`,
          sizeBytes: attemptImageDataUrl.length,
          dataUrl: attemptImageDataUrl,
        });
        persistedAttemptImageUrl = uploaded.dataUrl;
      }

      const marking = await markAttempt(
        {
          questionPrompt: ex.prompt,
          expectedAnswerKey: ex.answerKey,
          rubric: ex.rubric,
          originalErrorSummary: record.firstIncorrectStepSummary,
          submittedText: attemptText,
          preferredModel,
          images: persistedAttemptImageUrl
            ? [{ dataUrl: persistedAttemptImageUrl, label: 'Bài làm luyện tập' }]
            : attemptImageDataUrl
              ? [{ dataUrl: attemptImageDataUrl, label: 'Bài làm luyện tập' }]
              : [],
        },
        { signal: controller.signal }
      );

      if (!mountedRef.current || controller.signal.aborted) return;

      const newAttempt = {
        id: `att-${Date.now()}`,
        exerciseId: ex.id,
        submittedText: attemptText || '(Nộp bằng ảnh)',
        attachmentDataUrl: persistedAttemptImageUrl || attemptImageDataUrl || undefined,
        marking,
        score: marking.score,
        outcome: marking.outcome,
        submittedAt: new Date().toISOString(),
      };

      await onUpdateRecord(record.id, (latest) => ({
        ...latest,
        exerciseAttempts: [newAttempt, ...latest.exerciseAttempts],
        updatedAt: new Date().toISOString(),
      }));

      if (mountedRef.current) {
        setAttemptText('');
        setAttemptImageDataUrl(null);
      }
    } catch (err) {
      if (controller.signal.aborted || !mountedRef.current) return;
      setMarkingError((err as Error).message);
    } finally {
      if (mountedRef.current) {
        setMarkingLoading(false);
        onAiUsed?.();
      }
    }
  };

  const handleAttemptImageFile = async (files: FileList | null) => {
    if (!files || !files[0]) return;
    setMarkingError(null);
    try {
      const compressed = await compressImageFile(files[0]);
      setAttemptImageDataUrl(compressed.dataUrl);
    } catch (err) {
      setMarkingError((err as Error).message || 'Không thể xử lý ảnh bài làm.');
    }
  };

  const handleAddRecordAttachment = async (files: FileList | null) => {
    if (!files || !files[0]) return;
    setAttachmentError(null);
    setAttachmentBusy(true);
    try {
      const uid = auth.currentUser?.uid;
      if (!uid) {
        throw new Error('Phiên đăng nhập Google không còn hợp lệ. Vui lòng đăng nhập lại.');
      }
      const file = files[0];
      const compressed = await compressImageFile(file);
      const uploaded = await uploadAttachmentToFirestore(uid, {
        recordId: record.id,
        kind: 'attempt',
        mimeType: compressed.mimeType,
        fileName: file.name,
        sizeBytes: compressed.sizeBytes,
        dataUrl: compressed.dataUrl,
      });
      await onUpdateRecord(record.id, (latest) => ({
        ...latest,
        attachments: [...latest.attachments, uploaded],
        updatedAt: new Date().toISOString(),
      }));
    } catch (err) {
      setAttachmentError((err as Error).message || 'Không thể tải ảnh đính kèm lên.');
    } finally {
      setAttachmentBusy(false);
    }
  };

  const handleRemoveAttachment = async (attId: string) => {
    setAttachmentError(null);
    setAttachmentBusy(true);
    try {
      if (onDeleteAttachment) {
        await onDeleteAttachment(record.id, attId);
      } else {
        await onUpdateRecord(record.id, (latest) => ({
          ...latest,
          attachments: latest.attachments.filter((a) => a.id !== attId),
          updatedAt: new Date().toISOString(),
        }));
      }
    } catch (err) {
      setAttachmentError((err as Error).message || 'Không thể xóa ảnh đính kèm.');
    } finally {
      setAttachmentBusy(false);
    }
  };

  const handleCheckUnderstanding = async (ucId: string, question: string, expectedIdea: string) => {
    const answer = ucInputs[ucId]?.trim();
    if (!answer) return;
    ucAbortRef.current?.abort();
    const controller = new AbortController();
    ucAbortRef.current = controller;

    setUcError(null);
    setUcLoadingId(ucId);
    try {
      const res = await checkUnderstanding(
        {
          question,
          expectedIdea,
          userAnswer: answer,
          preferredModel,
        },
        { signal: controller.signal }
      );
      if (!mountedRef.current || controller.signal.aborted) return;
      await onUpdateRecord(record.id, (latest) => {
        const existing = latest.understandingResponses.filter((r) => r.checkId !== ucId);
        return {
          ...latest,
          understandingResponses: [
            ...existing,
            {
              checkId: ucId,
              userAnswer: answer,
              isClear: res.isClear,
              feedback: res.feedback,
              answeredAt: new Date().toISOString(),
            },
          ],
          updatedAt: new Date().toISOString(),
        };
      });
    } catch (err) {
      if (controller.signal.aborted || !mountedRef.current) return;
      setUcError((err as Error).message);
    } finally {
      if (mountedRef.current) {
        setUcLoadingId(null);
        onAiUsed?.();
      }
    }
  };

  const handleReportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!record.analysis) return;
    void onUpdateRecord(record.id, (latest) =>
      latest.analysis
        ? {
            ...latest,
            analysis: {
              ...latest.analysis,
              reportedIncorrect: true,
              reportReason: reportText.trim() || 'Học sinh đánh dấu cần xem lại giải thích AI.',
            },
            updatedAt: new Date().toISOString(),
          }
        : latest
    );
    setShowReportBox(false);
  };

  const handleSaveMethod = (m: SolutionMethod) => {
    onSaveMethodToLibrary({
      id: `meth-${Date.now()}`,
      title: m.name,
      subject: record.subject,
      topic: record.topic,
      recognitionSignals: m.recognitionSignals,
      coreIdea: m.coreIdea,
      conditions: m.conditions,
      limitations: m.limitations,
      commonTraps: m.commonTraps,
      steps: m.steps,
      linkedErrorIds: [record.id],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  };

  const analysis = record.analysis;
  const effectiveStatus = evaluateRecordStatus(record);
  const activeExercise =
    analysis?.similarExercises.find((e) => e.id === selectedExId) ||
    analysis?.similarExercises[0];

  const tabs: Array<{ id: DetailTab; label: string }> = [
    { id: 'original', label: 'Đề bài & Bài làm' },
    { id: 'diagnosis', label: 'Chẩn đoán & Nền tảng' },
    { id: 'solution', label: 'Lời giải & Tư duy' },
    { id: 'methods', label: 'Giải nhanh & So sánh' },
    { id: 'practice', label: 'Luyện tập & Kiểm tra' },
    { id: 'history', label: 'Lịch sử ôn tập' },
  ];

  return (
    <div className="space-y-6 min-w-0">
      {/* Header */}
      <header className="pb-5 border-b border-[#E7E5D8] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#718071] hover:text-[#23352A] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Quay lại sổ tay</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void runGeminiAnalysis(Boolean(analysis))}
              disabled={analyzing}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-xs font-semibold hover:bg-[#173D24] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {analyzing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>
                {analyzing
                  ? 'Gemini AI đang phân tích...'
                  : analysis
                    ? 'Phân tích lại bằng Gemini AI'
                    : 'Phân tích với Gemini AI'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleArchive(record.id)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E7E5D8] bg-[#FAFAEF] text-xs font-medium text-[#23352A] hover:bg-[#F1F4EA] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Archive className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{record.archived ? 'Khôi phục' : 'Lưu trữ'}</span>
            </button>
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#718071] mb-1.5">
            <span className="font-medium text-[#3F7334]">{record.subject}</span>
            <span aria-hidden="true">·</span>
            <span>{record.topic}</span>
            <span aria-hidden="true">·</span>
            <span>{ERROR_CATEGORY_LABELS[record.errorCategory]}</span>
            <span aria-hidden="true">·</span>
            <StatusIndicator status={effectiveStatus} />
          </div>

          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#173D24] leading-snug break-words">
            <MathText text={record.title} />
          </h1>

          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#718071] tabular-nums">
            <span>Tạo ngày: {new Date(record.createdAt).toLocaleDateString('vi-VN')}</span>
            <span aria-hidden="true">·</span>
            <span>Ôn tiếp theo: {new Date(record.reviewCard.dueAt).toLocaleDateString('vi-VN')}</span>
            {analysis && (
              <>
                <span aria-hidden="true">·</span>
                <span>Phân tích: Gemini AI ({analysis.model})</span>
              </>
            )}
          </div>
        </div>
      </header>

      {analysisError && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-[#B84B43]/10 border border-[#B84B43]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-[#B84B43]"
        >
          <span>{analysisError}</span>
          <button
            type="button"
            onClick={() => void runGeminiAnalysis(Boolean(analysis))}
            className="px-3 py-1.5 rounded-lg bg-[#B84B43] text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Thử lại
          </button>
        </div>
      )}

      {/* Notebook Tabs */}
      <nav aria-label="Các trang phân tích lỗi sai" className="border-b border-[#E7E5D8] overflow-x-auto max-w-full">
        <div className="flex items-center gap-1 min-w-max">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 sm:px-4 py-2.5 text-xs sm:text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'border-[#245A2E] text-[#173D24] font-semibold'
                    : 'border-transparent text-[#718071] hover:text-[#23352A]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Notebook Surface */}
      <div className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-4 sm:p-8 min-w-0">
        {/* TAB 1: ORIGINAL */}
        {activeTab === 'original' && (
          <div className="space-y-8">
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-semibold text-[#173D24]">
                  Đề bài gốc
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setOcrDraft(record.promptText || record.ocrText);
                    setEditingOcr((v) => !v);
                  }}
                  className="text-xs font-medium text-[#245A2E] hover:underline cursor-pointer"
                >
                  {editingOcr ? 'Đóng chỉnh sửa' : 'Sửa văn bản đề bài / OCR'}
                </button>
              </div>

              {editingOcr ? (
                <div className="space-y-3">
                  <textarea
                    rows={4}
                    value={ocrDraft}
                    onChange={(e) => setOcrDraft(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveOcrEdit()}
                    className="px-4 py-2 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-xs font-semibold cursor-pointer"
                  >
                    Lưu văn bản đã sửa
                  </button>
                </div>
              ) : (
                <div className="text-base leading-relaxed text-[#23352A] bg-[#F7F6ED] p-4 rounded-lg border border-[#E7E5D8]">
                  <MathText text={record.promptText || record.ocrText || 'Chưa có văn bản đề bài.'} />
                </div>
              )}
            </section>

            <section className="pt-6 border-t border-[#E7E5D8] space-y-3">
              <h2 className="font-display text-lg font-semibold text-[#173D24]">
                Bài làm ban đầu của bạn
              </h2>
              <div className="text-sm leading-relaxed text-[#23352A] bg-[#F7F6ED] p-4 rounded-lg border border-[#E7E5D8]">
                <MathText text={record.learnerAttemptText || 'Chưa nhập lời giải dạng chữ.'} />
              </div>
              {record.learnerReflection && (
                <p className="text-sm text-[#718071]">
                  <strong className="text-[#23352A]">Ghi chú suy nghĩ lúc làm bài:</strong>{' '}
                  <MathText text={record.learnerReflection} />
                </p>
              )}
            </section>

            {record.teacherCorrectionText && (
              <section className="pt-6 border-t border-[#E7E5D8] space-y-2">
                <h2 className="font-display text-lg font-semibold text-[#173D24]">
                  Đáp án / Sửa bài tham chiếu
                </h2>
                <div className="text-sm leading-relaxed text-[#23352A] bg-[#F1F4EA] p-4 rounded-lg border border-[#E7E5D8]">
                  <MathText text={record.teacherCorrectionText} />
                </div>
              </section>
            )}

            <section className="pt-6 border-t border-[#E7E5D8] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-semibold text-[#173D24]">
                  Hình ảnh đính kèm
                </h2>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E7E5D8] bg-[#F1F4EA] text-xs font-medium text-[#173D24] cursor-pointer">
                  <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{attachmentBusy ? 'Đang xử lý...' : 'Thêm ảnh'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      void handleAddRecordAttachment(e.target.files);
                      e.target.value = '';
                    }}
                    className="sr-only"
                  />
                </label>
              </div>

              <p className="text-xs text-[#718071] flex items-start gap-1.5">
                <Info className="w-3.5 h-3.5 text-[#245A2E] shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Ảnh được tự động nén gọn và lưu riêng theo tài khoản. Tránh đưa thông tin cá nhân nhạy cảm vào ảnh trước khi gửi Gemini AI Free Tier phân tích.
                </span>
              </p>

              {attachmentError && (
                <div role="alert" className="text-xs text-[#B84B43]">
                  {attachmentError}
                </div>
              )}

              {record.attachments.length === 0 ? (
                <p className="text-sm text-[#718071]">Chưa có ảnh chụp đính kèm cho bản ghi này.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                  {record.attachments.map((att) => (
                    <figure key={att.id} className="border border-[#E7E5D8] rounded-lg overflow-hidden bg-[#F7F6ED]">
                      <AttachmentImage
                        src={att.dataUrl}
                        alt={att.fileName}
                        className="w-full h-44 object-contain bg-white"
                      />
                      <figcaption className="px-3 py-2 text-xs text-[#718071] flex items-center justify-between gap-2">
                        <span className="truncate">
                          {att.kind === 'question' ? 'Đề bài' : att.kind === 'attempt' ? 'Bài làm' : 'Đáp án'} · {att.fileName}
                        </span>
                        <button
                          type="button"
                          disabled={attachmentBusy}
                          onClick={() => void handleRemoveAttachment(att.id)}
                          aria-label={`Xóa ảnh ${att.fileName}`}
                          className="text-[#B84B43] hover:underline shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </figcaption>
                    </figure>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* EMPTY ANALYSIS STATE FOR TABS 2-5 */}
        {activeTab !== 'original' && activeTab !== 'history' && !analysis && (
          <div className="py-12 text-center max-w-lg mx-auto space-y-4">
            <Sparkles className="w-9 h-9 text-[#3F7334] mx-auto" aria-hidden="true" />
            <h2 className="font-display text-xl font-semibold text-[#173D24]">
              Chưa có phân tích từ Gemini AI
            </h2>
            <p className="text-sm text-[#718071] leading-relaxed">
              Nhấn nút bên dưới để Gemini AI xác định bước sai đầu tiên, giải thích kiến thức nền tảng, so sánh cách giải nhanh và tạo bài tập tương tự.
            </p>
            <button
              type="button"
              onClick={() => void runGeminiAnalysis(false)}
              disabled={analyzing}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-sm font-semibold hover:bg-[#173D24] disabled:opacity-60 cursor-pointer"
            >
              {analyzing ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{analyzing ? 'Đang phân tích...' : 'Phân tích ngay với Gemini AI'}</span>
            </button>
          </div>
        )}

        {/* TAB 2: DIAGNOSIS & FOUNDATIONS */}
        {activeTab === 'diagnosis' && analysis && (
          <div className="space-y-8">
            {analysis.uncertainties.length > 0 && (
              <div className="p-4 rounded-xl bg-[#B98532]/10 border border-[#B98532]/30 text-sm text-[#23352A] space-y-1">
                <div className="font-semibold text-[#B98532] flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                  <span>Điểm cần bạn kiểm tra hoặc bổ sung thêm</span>
                </div>
                <ul className="list-disc pl-5 space-y-1">
                  {analysis.uncertainties.map((u, idx) => (
                    <li key={idx}>
                      <MathText text={u} />
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* First Incorrect Step */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-xl font-semibold text-[#173D24]">
                  Bước sai đầu tiên
                </h2>
                <span className="text-xs font-medium text-[#718071]">
                  Độ tin cậy chẩn đoán:{' '}
                  <strong className="text-[#23352A]">
                    {analysis.firstIncorrectStep.confidence === 'high'
                      ? 'Cao'
                      : analysis.firstIncorrectStep.confidence === 'medium'
                        ? 'Trung bình'
                        : 'Thấp'}
                  </strong>
                </span>
              </div>

              <div className="p-5 rounded-xl bg-[#F1F4EA]/65 space-y-3 text-sm">
                <div>
                  <span className="text-xs font-medium text-[#718071]">Vị trí: </span>
                  <span className="font-medium text-[#173D24]">
                    <MathText text={analysis.firstIncorrectStep.stepReference} />
                  </span>
                </div>
                <div className="pt-2 border-t border-[#E7E5D8]">
                  <span className="text-xs font-medium text-[#718071]">Phần bạn đã viết: </span>
                  <div className="mt-1 font-medium text-[#23352A]">
                    <MathText text={analysis.firstIncorrectStep.learnerWork} />
                  </div>
                </div>
                <div className="pt-2 border-t border-[#E7E5D8]">
                  <span className="text-xs font-medium text-[#B84B43]">Vì sao bước này chưa đúng: </span>
                  <p className="mt-1 leading-relaxed text-[#23352A]">
                    <MathText text={analysis.firstIncorrectStep.issue} />
                  </p>
                </div>
              </div>
            </section>

            {/* Root Cause & Hypotheses */}
            <section className="pt-6 border-t border-[#E7E5D8] space-y-3">
              <h2 className="font-display text-xl font-semibold text-[#173D24]">
                Chẩn đoán nguyên nhân gốc rễ
              </h2>
              <p className="text-sm text-[#718071]">
                Nhóm lỗi: <strong className="text-[#23352A]">{ERROR_CATEGORY_LABELS[analysis.errorDiagnosis.category]}</strong>
              </p>
              <p className="text-sm leading-relaxed text-[#23352A]">
                <MathText text={analysis.errorDiagnosis.rootCause} />
              </p>

              {analysis.errorDiagnosis.evidence.length > 0 && (
                <div className="space-y-1.5 pt-2">
                  <div className="text-xs font-semibold text-[#718071]">Bằng chứng trong bài làm:</div>
                  <ul className="list-disc pl-5 text-sm space-y-1">
                    {analysis.errorDiagnosis.evidence.map((ev, i) => (
                      <li key={i}>
                        <MathText text={ev} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {analysis.errorDiagnosis.hypothesesToConfirm.length > 0 && (
                <div className="mt-3 p-4 rounded-xl bg-[#F1F4EA] border border-[#E7E5D8] space-y-2">
                  <div className="text-xs font-semibold text-[#173D24]">
                    Giả thuyết cần bạn xác nhận:
                  </div>
                  {analysis.errorDiagnosis.hypothesesToConfirm.map((hyp, i) => {
                    const confirmed = record.confirmedHypotheses.includes(hyp);
                    return (
                      <div key={i} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                        <span>
                          <MathText text={hyp} />
                        </span>
                        <button
                          type="button"
                          onClick={() => handleConfirmHypothesis(hyp)}
                          disabled={confirmed}
                          className={`px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                            confirmed
                              ? 'bg-[#47764B]/15 text-[#47764B]'
                              : 'bg-[#FAFAEF] border border-[#E7E5D8] text-[#173D24] hover:bg-[#E9EDDF]'
                          }`}
                        >
                          {confirmed ? 'Đã xác nhận đúng' : 'Đúng với suy nghĩ của mình'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Knowledge from Foundations */}
            <section className="pt-6 border-t border-[#E7E5D8] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-xl font-semibold text-[#173D24]">
                  Kiến thức từ nền tảng
                </h2>
                <div className="flex items-center gap-1 p-1 bg-[#F1F4EA] rounded-lg max-w-full overflow-x-auto">
                  {(
                    [
                      { id: 'quick', label: 'Hiểu nhanh' },
                      { id: 'detailed', label: 'Chi tiết' },
                      { id: 'deep', label: 'Chuyên sâu' },
                    ] as const
                  ).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setDepthView(d.id)}
                      className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                        depthView === d.id
                          ? 'bg-[#FAFAEF] text-[#173D24] shadow-xs'
                          : 'text-[#718071] hover:text-[#23352A]'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              {analysis.prerequisites.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-[#718071]">Kiến thức cần nắm trước:</div>
                  <ul className="list-disc pl-5 text-sm space-y-1">
                    {analysis.prerequisites.map((p, i) => (
                      <li key={i}>
                        <MathText text={p} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="space-y-4 text-sm leading-relaxed">
                <div>
                  <h3 className="font-semibold text-[#173D24]">Trực giác cốt lõi</h3>
                  <p className="mt-1">
                    <MathText text={analysis.deepExplanation.intuition} />
                  </p>
                </div>

                {(depthView === 'detailed' || depthView === 'deep') && (
                  <>
                    <div>
                      <h3 className="font-semibold text-[#173D24]">Diễn giải chuẩn mực</h3>
                      <p className="mt-1">
                        <MathText text={analysis.deepExplanation.formalExplanation} />
                      </p>
                    </div>
                    <div>
                      <h3 className="font-semibold text-[#173D24]">Vì sao quy tắc này đúng</h3>
                      <p className="mt-1">
                        <MathText text={analysis.deepExplanation.whyItWorks} />
                      </p>
                    </div>
                  </>
                )}

                {depthView === 'deep' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                    <div className="p-4 rounded-xl bg-[#F7F6ED] border border-[#E7E5D8]">
                      <h3 className="font-semibold text-[#173D24] mb-1.5">Điều kiện áp dụng</h3>
                      <ul className="list-disc pl-5 space-y-1">
                        {analysis.deepExplanation.conditions.map((c, i) => (
                          <li key={i}>
                            <MathText text={c} />
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="p-4 rounded-xl bg-[#F7F6ED] border border-[#E7E5D8]">
                      <h3 className="font-semibold text-[#B84B43] mb-1.5">Phản ví dụ khi dùng sai</h3>
                      <ul className="list-disc pl-5 space-y-1">
                        {analysis.deepExplanation.counterexamples.map((c, i) => (
                          <li key={i}>
                            <MathText text={c} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-[#E7E5D8] flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setShowReportBox((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs text-[#718071] hover:text-[#B84B43] cursor-pointer"
                >
                  <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {analysis.reportedIncorrect
                      ? 'Đã ghi nhận báo cáo cần kiểm tra lại'
                      : 'Báo cáo giải thích AI chưa chính xác'}
                  </span>
                </button>
              </div>

              {showReportBox && (
                <form onSubmit={handleReportSubmit} className="p-4 rounded-xl bg-[#F7F6ED] border border-[#E7E5D8] space-y-3">
                  <label htmlFor="report-reason" className="block text-xs font-medium text-[#23352A]">
                    Điểm nào bạn thấy chưa chính xác?
                  </label>
                  <input
                    id="report-reason"
                    type="text"
                    value={reportText}
                    onChange={(e) => setReportText(e.target.value)}
                    placeholder="Ví dụ: Dấu bất đẳng thức ở bước 3 bị ngược..."
                    className="w-full px-3 py-2 text-sm bg-[#FAFAEF] border border-[#E7E5D8] rounded-lg"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-lg bg-[#245A2E] text-white text-xs font-semibold cursor-pointer"
                  >
                    Gửi ghi chú kiểm tra
                  </button>
                </form>
              )}
            </section>
          </div>
        )}

        {/* TAB 3: SOLUTION & THINKING PATH */}
        {activeTab === 'solution' && analysis && (
          <div className="space-y-8">
            <section className="space-y-4">
              <h2 className="font-display text-xl font-semibold text-[#173D24]">
                Lời giải đúng từng bước
              </h2>
              <div className="space-y-3">
                {analysis.correctSolution.steps.map((step) => (
                  <div
                    key={step.stepNumber}
                    className={`p-4 rounded-xl border ${
                      step.isKeyDecision
                        ? 'bg-[#F1F4EA] border-[#3F7334]/40'
                        : 'bg-[#F7F6ED] border-[#E7E5D8]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#3F7334]">
                      <span>Bước {step.stepNumber}</span>
                      {step.isKeyDecision && (
                        <span className="text-[#173D24]">Điểm quyết định then chốt</span>
                      )}
                    </div>
                    <div className="mt-1.5 text-sm font-medium text-[#173D24]">
                      <MathText text={step.expression} />
                    </div>
                    <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#718071]">
                      <div>
                        <strong className="text-[#23352A]">Mục đích:</strong>{' '}
                        <MathText text={step.purpose} />
                      </div>
                      <div>
                        <strong className="text-[#23352A]">Cơ sở:</strong>{' '}
                        <MathText text={step.justification} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {analysis.correctSolution.verification && (
                <div className="p-4 rounded-xl bg-[#47764B]/10 border border-[#47764B]/30 text-sm text-[#23352A]">
                  <strong className="text-[#47764B]">Kiểm chứng lại đáp số: </strong>
                  <MathText text={analysis.correctSolution.verification} />
                </div>
              )}
            </section>

            {/* Thinking Path */}
            <section className="pt-6 border-t border-[#E7E5D8] space-y-4">
              <h2 className="font-display text-xl font-semibold text-[#173D24]">
                Lộ trình tư duy giải bài
              </h2>
              <p className="text-sm text-[#718071]">
                <MathText text={analysis.thinkingPath.strategySelectionReason} />
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-[#173D24]">
                    Các câu hỏi tự vấn trước khi giải
                  </h3>
                  <ul className="list-disc pl-5 text-sm space-y-2">
                    {analysis.thinkingPath.questionsToAsk.map((q, i) => (
                      <li key={i}>
                        <MathText text={q} />
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-[#173D24]">
                    Sơ đồ dòng quyết định
                  </h3>
                  <ol className="space-y-2">
                    {analysis.thinkingPath.decisionSteps.map((ds, i) => (
                      <li
                        key={i}
                        className="p-3 rounded-lg bg-[#F7F6ED] border border-[#E7E5D8] text-sm flex items-start gap-2.5"
                      >
                        <span className="font-mono text-xs font-semibold text-[#245A2E] mt-0.5 tabular-nums">
                          {String(i + 1).padStart(2, '0')}
                        </span>
                        <span>
                          <MathText text={ds} />
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* TAB 4: FAST METHODS & COMPARISON */}
        {activeTab === 'methods' && analysis && (
          <div className="space-y-8">
            <section className="space-y-4">
              <h2 className="font-display text-xl font-semibold text-[#173D24]">
                Các phương pháp giải & Cách giải nhanh hợp lệ
              </h2>
              <div className="space-y-5">
                {analysis.methods.map((m, idx) => {
                  const alreadySaved = savedMethodTitles.includes(m.name);
                  const condLimits = [...m.conditions, ...m.limitations];
                  return (
                    <div
                      key={idx}
                      className="p-5 rounded-xl bg-[#F7F6ED] border border-[#E7E5D8] space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="text-xs font-medium text-[#3F7334]">
                            {m.type === 'standard'
                              ? 'Phương pháp chuẩn'
                              : m.type === 'fast'
                                ? 'Giải nhanh hợp lệ'
                                : 'Hướng tiếp cận khác'}
                          </div>
                          <h3 className="font-display text-lg font-semibold text-[#173D24] mt-0.5">
                            <MathText text={m.name} />
                          </h3>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleSaveMethod(m)}
                          disabled={alreadySaved}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E7E5D8] bg-[#FAFAEF] text-xs font-medium text-[#173D24] hover:bg-[#E9EDDF] disabled:opacity-60 cursor-pointer"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{alreadySaved ? 'Đã lưu vào Thư viện' : 'Lưu vào Thư viện'}</span>
                        </button>
                      </div>

                      <p className="text-sm leading-relaxed">
                        <strong>Ý tưởng cốt lõi: </strong>
                        <MathText text={m.coreIdea} />
                      </p>

                      {m.recognitionSignals.length > 0 && (
                        <div className="text-sm">
                          <strong>Dấu hiệu nhận diện: </strong>
                          {m.recognitionSignals.map((sig, sIdx) => (
                            <span key={sIdx}>
                              {sIdx > 0 ? '; ' : ''}
                              <MathText text={sig} />
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="text-sm">
                        <strong>Các bước áp dụng:</strong>
                        <ol className="list-decimal pl-5 mt-1 space-y-1">
                          {m.steps.map((st, sIdx) => (
                            <li key={sIdx}>
                              <MathText text={st} />
                            </li>
                          ))}
                        </ol>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-2 border-t border-[#E7E5D8]">
                        <div>
                          <strong className="text-[#173D24]">Điều kiện & giới hạn: </strong>
                          <span>
                            {condLimits.length > 0
                              ? condLimits.map((item, i) => (
                                  <span key={i}>
                                    {i > 0 ? '; ' : ''}
                                    <MathText text={item} />
                                  </span>
                                ))
                              : 'Không có'}
                          </span>
                        </div>
                        <div>
                          <strong className="text-[#B84B43]">Bẫy thường gặp: </strong>
                          <span>
                            {m.commonTraps.length > 0
                              ? m.commonTraps.map((trap, i) => (
                                  <span key={i}>
                                    {i > 0 ? '; ' : ''}
                                    <MathText text={trap} />
                                  </span>
                                ))
                              : 'Không có'}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {analysis.methodComparison.length > 0 && (
              <section className="pt-6 border-t border-[#E7E5D8] space-y-3">
                <h2 className="font-display text-xl font-semibold text-[#173D24]">
                  Bảng so sánh phương pháp
                </h2>
                <div className="overflow-x-auto border border-[#E7E5D8] rounded-xl">
                  <table className="w-full text-left text-sm border-collapse">
                    <thead className="bg-[#F1F4EA] text-xs font-semibold text-[#173D24]">
                      <tr>
                        <th className="p-3 border-b border-[#E7E5D8]">Phương pháp</th>
                        <th className="p-3 border-b border-[#E7E5D8]">Khi nào nên dùng</th>
                        <th className="p-3 border-b border-[#E7E5D8]">Ưu điểm chính</th>
                        <th className="p-3 border-b border-[#E7E5D8]">Giới hạn</th>
                        <th className="p-3 border-b border-[#E7E5D8]">Cần lưu ý</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7E5D8] bg-[#FAFAEF]">
                      {analysis.methodComparison.map((row, idx) => (
                        <tr key={idx}>
                          <td className="p-3 font-medium text-[#173D24]">
                            <MathText text={row.method} />
                          </td>
                          <td className="p-3">
                            <MathText text={row.bestUseCase} />
                          </td>
                          <td className="p-3">
                            <MathText text={row.mainAdvantage} />
                          </td>
                          <td className="p-3">
                            <MathText text={row.limitation} />
                          </td>
                          <td className="p-3 text-[#B84B43]">
                            <MathText text={row.watchOutFor} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        )}

        {/* TAB 5: PRACTICE & UNDERSTANDING CHECK */}
        {activeTab === 'practice' && analysis && (
          <div className="space-y-8">
            {/* Progressive Exercises */}
            <section className="space-y-4">
              <h2 className="font-display text-xl font-semibold text-[#173D24]">
                Bài tập tương tự & Vận dụng (5 mức độ)
              </h2>

              <div className="flex flex-wrap gap-1.5 p-1 bg-[#F1F4EA] rounded-lg max-w-full">
                {analysis.similarExercises.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => setSelectedExId(ex.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                      (activeExercise?.id || '') === ex.id
                        ? 'bg-[#FAFAEF] text-[#173D24] shadow-xs'
                        : 'text-[#718071] hover:text-[#23352A]'
                    }`}
                  >
                    {DIFFICULTY_LABELS[ex.difficulty] || ex.difficulty}
                  </button>
                ))}
              </div>

              {activeExercise && (
                <div className="p-4 sm:p-5 rounded-xl bg-[#F7F6ED] border border-[#E7E5D8] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#718071]">
                    <span>
                      Kỹ năng kiểm tra: <MathText text={activeExercise.skillTested} />
                    </span>
                    <span>
                      Định dạng: <MathText text={activeExercise.expectedAnswerFormat} />
                    </span>
                  </div>

                  <div className="text-base font-medium text-[#173D24]">
                    <MathText text={activeExercise.prompt} />
                  </div>

                  <p className="text-xs text-[#718071]">
                    Mục tiêu: <MathText text={activeExercise.learningObjective} />
                  </p>

                  {/* Submit New Attempt */}
                  <div className="pt-3 border-t border-[#E7E5D8] space-y-3">
                    <label
                      htmlFor="practice-attempt-input"
                      className="block text-xs font-semibold text-[#173D24]"
                    >
                      Nộp bài làm mới của bạn (nhập lời giải hoặc tải ảnh)
                    </label>
                    <textarea
                      id="practice-attempt-input"
                      rows={3}
                      value={attemptText}
                      onChange={(e) => setAttemptText(e.target.value)}
                      placeholder="Trình bày từng bước giải của bạn để Gemini AI chấm và đối chiếu với lỗi sai cũ..."
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAEF] border border-[#E7E5D8] rounded-lg"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E7E5D8] bg-[#FAFAEF] text-xs font-medium text-[#23352A] cursor-pointer">
                          <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Tải ảnh bài làm mới</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={(e) => {
                              void handleAttemptImageFile(e.target.files);
                              e.target.value = '';
                            }}
                            className="sr-only"
                          />
                        </label>
                        {attemptImageDataUrl && (
                          <span className="text-xs text-[#47764B]">Đã nén & chọn ảnh bài làm</span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedKeys((prev) => ({
                              ...prev,
                              [activeExercise.id]: !prev[activeExercise.id],
                            }))
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E7E5D8] bg-[#FAFAEF] text-xs font-medium text-[#718071] hover:text-[#23352A] cursor-pointer"
                        >
                          {revealedKeys[activeExercise.id] ? (
                            <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {revealedKeys[activeExercise.id]
                              ? 'Ẩn đáp án mẫu'
                              : 'Xem đáp án mẫu'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleMarkExercise(activeExercise)}
                          disabled={markingLoading}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-xs font-semibold hover:bg-[#173D24] disabled:opacity-60 cursor-pointer"
                        >
                          {markingLoading ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>{markingLoading ? 'Đang chấm...' : 'Chấm bài từng bước'}</span>
                        </button>
                      </div>
                    </div>

                    <p className="text-[11px] text-[#718071]">
                      Lưu ý quyền riêng tư: Ảnh gửi chấm qua Gemini AI Free Tier không nên chứa thông tin cá nhân nhạy cảm.
                    </p>

                    {markingError && (
                      <div role="alert" className="text-xs text-[#B84B43]">
                        {markingError}
                      </div>
                    )}

                    {revealedKeys[activeExercise.id] && (
                      <div className="p-4 rounded-lg bg-[#F1F4EA] border border-[#E7E5D8] text-sm space-y-1.5">
                        <div>
                          <strong className="text-[#173D24]">Đáp án chuẩn: </strong>
                          <MathText text={activeExercise.answerKey} />
                        </div>
                        <div className="text-xs text-[#718071]">
                          <strong>Tiêu chí chấm: </strong>
                          {activeExercise.rubric.map((r, i) => (
                            <span key={i}>
                              {i > 0 ? ' · ' : ''}
                              <MathText text={r} />
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Attempts for this exercise */}
                  {record.exerciseAttempts
                    .filter((att) => att.exerciseId === activeExercise.id)
                    .map((att) => (
                      <div
                        key={att.id}
                        className="p-4 rounded-xl bg-[#FAFAEF] border border-[#E7E5D8] space-y-2 text-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#173D24]">
                            Kết quả chấm: {att.score}/100 (
                            {att.outcome === 'correct'
                              ? 'Đạt'
                              : att.outcome === 'partial'
                                ? 'Đúng một phần'
                                : 'Chưa đạt'}
                            )
                          </span>
                          <span className="text-xs text-[#718071] tabular-nums">
                            {new Date(att.submittedAt).toLocaleString('vi-VN')}
                          </span>
                        </div>

                        {att.marking && (
                          <div className="space-y-2 text-xs">
                            {att.marking.needsClearerImage && (
                              <p className="text-[#B84B43] font-medium">
                                Ảnh bài làm chưa đủ rõ nét. Vui lòng chụp lại rõ hơn để chấm chính xác.
                              </p>
                            )}
                            <p>
                              <strong>Đối chiếu lỗi sai cũ:</strong>{' '}
                              <MathText text={att.marking.comparisonWithOriginalError} />
                            </p>
                            <p>
                              <strong>Hướng sửa bài:</strong>{' '}
                              <MathText text={att.marking.repairGuidance} />
                            </p>
                            {att.marking.stepFeedback.length > 0 && (
                              <ul className="space-y-1 pt-1">
                                {att.marking.stepFeedback.map((sf, idx) => (
                                  <li key={idx}>
                                    <span
                                      className={
                                        sf.status === 'correct'
                                          ? 'text-[#47764B] font-semibold'
                                          : sf.status === 'warning'
                                            ? 'text-[#B98532] font-semibold'
                                            : 'text-[#B84B43] font-semibold'
                                      }
                                    >
                                      [{sf.status === 'correct' ? 'Đúng' : sf.status === 'warning' ? 'Lưu ý' : 'Sai'}]
                                    </span>{' '}
                                    <MathText text={sf.step} /> — <MathText text={sf.comment} />
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                </div>
              )}
            </section>

            {/* Understanding Check */}
            <section className="pt-6 border-t border-[#E7E5D8] space-y-4">
              <h2 className="font-display text-xl font-semibold text-[#173D24]">
                Kiểm tra hiểu bản chất
              </h2>
              {ucError && (
                <div role="alert" className="text-xs text-[#B84B43]">
                  {ucError}
                </div>
              )}
              <div className="space-y-4">
                {analysis.understandingChecks.map((uc) => {
                  const savedResp = record.understandingResponses.find((r) => r.checkId === uc.id);
                  return (
                    <div
                      key={uc.id}
                      className="p-4 rounded-xl bg-[#F7F6ED] border border-[#E7E5D8] space-y-2.5 text-sm"
                    >
                      <div className="font-medium text-[#173D24]">
                        <MathText text={uc.question} />
                      </div>
                      <div className="text-xs text-[#718071]">
                        Gợi ý suy nghĩ: <MathText text={uc.hint} />
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={ucInputs[uc.id] ?? savedResp?.userAnswer ?? ''}
                          onChange={(e) =>
                            setUcInputs((prev) => ({ ...prev, [uc.id]: e.target.value }))
                          }
                          placeholder="Trả lời ngắn bằng ngôn ngữ của bạn..."
                          className="flex-1 min-w-0 px-3 py-2 text-sm bg-[#FAFAEF] border border-[#E7E5D8] rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            void handleCheckUnderstanding(uc.id, uc.question, uc.expectedIdea)
                          }
                          disabled={ucLoadingId === uc.id}
                          className="px-4 py-2 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-xs font-semibold hover:bg-[#173D24] whitespace-nowrap cursor-pointer"
                        >
                          {ucLoadingId === uc.id ? 'Đang kiểm tra...' : 'Kiểm tra hiểu bài'}
                        </button>
                      </div>
                      {savedResp?.feedback && (
                        <div
                          className={`p-3 rounded-lg text-xs ${
                            savedResp.isClear
                              ? 'bg-[#47764B]/10 text-[#173D24]'
                              : 'bg-[#B98532]/10 text-[#23352A]'
                          }`}
                        >
                          <strong>Nhận xét từ Gemini AI:</strong>{' '}
                          <MathText text={savedResp.feedback} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* TAB 6: REVIEW HISTORY */}
        {activeTab === 'history' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl bg-[#F7F6ED] border border-[#E7E5D8]">
                <div className="text-xs text-[#718071]">Trạng thái làm chủ</div>
                <div className="mt-1.5">
                  <StatusIndicator status={effectiveStatus} />
                </div>
              </div>
              <div className="p-4 rounded-xl bg-[#F7F6ED] border border-[#E7E5D8]">
                <div className="text-xs text-[#718071]">Số lần ôn đạt</div>
                <div className="mt-1 font-mono text-lg font-semibold text-[#173D24] tabular-nums">
                  {record.reviewCard.reps}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-[#F7F6ED] border border-[#E7E5D8]">
                <div className="text-xs text-[#718071]">Số lần quên (Lapses)</div>
                <div className="mt-1 font-mono text-lg font-semibold text-[#173D24] tabular-nums">
                  {record.reviewCard.lapses}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-[#F7F6ED] border border-[#E7E5D8]">
                <div className="text-xs text-[#718071]">Độ ổn định (ngày)</div>
                <div className="mt-1 font-mono text-lg font-semibold text-[#173D24] tabular-nums">
                  {record.reviewCard.stability}
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#F1F4EA] border border-[#E7E5D8] text-xs text-[#23352A] leading-relaxed">
              <strong>Điều kiện đạt trạng thái "Đã làm chủ":</strong> Cần ít nhất 2 lượt ôn tập thành công theo lịch FSRS và tối thiểu 1 bài tập luyện tập hoặc vận dụng đạt từ 80 điểm trở lên (không tự động đánh dấu làm chủ chỉ vì chọn mức "Dễ").
            </div>

            <div className="space-y-3">
              <h2 className="font-display text-lg font-semibold text-[#173D24]">
                Nhật ký các lần ôn tập
              </h2>
              {record.reviewLogs.length === 0 ? (
                <p className="text-sm text-[#718071]">Chưa có lượt ôn tập nào được ghi lại.</p>
              ) : (
                <ul className="divide-y divide-[#E7E5D8] border border-[#E7E5D8] rounded-xl bg-[#F7F6ED]">
                  {record.reviewLogs.map((log) => (
                    <li key={log.id} className="p-4 text-sm space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs text-[#718071]">
                        <span className="font-semibold text-[#173D24]">
                          Đánh giá:{' '}
                          {log.rating === 'again'
                            ? 'Lại'
                            : log.rating === 'hard'
                              ? 'Khó'
                              : log.rating === 'good'
                                ? 'Tốt'
                                : 'Dễ'}
                        </span>
                        <span className="tabular-nums">
                          {new Date(log.reviewedAt).toLocaleString('vi-VN')}
                        </span>
                      </div>
                      <p className="text-[#23352A]">
                        <MathText text={log.feedback} />
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
