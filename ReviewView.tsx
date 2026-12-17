import React, { useMemo, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, ImagePlus, Loader2, RotateCw } from 'lucide-react';
import type { ErrorRecord, GeminiModelId, MarkingResult, ReviewRating } from '../types/sen';
import { evaluateRecordStatus, getReviewBucket, scheduleReview } from '../utils/fsrs';
import { markAttempt } from '../services/geminiClient';
import { compressImageFile } from '../utils/imageCompression';
import { MathText } from './MathText';
import { AttachmentImage } from './AttachmentImage';
import { StatusIndicator } from './StatusIndicator';

interface ReviewViewProps {
  records: ErrorRecord[];
  initialSelectedRecordId?: string;
  preferredModel?: GeminiModelId;
  onAiUsed?: () => void;
  onCompleteReview: (
    recordId: string,
    rating: ReviewRating,
    submittedText: string,
    reflectionNote: string,
    marking?: MarkingResult
  ) => void;
  onOpenRecord: (id: string) => void;
}

type QueueTab = 'due_today' | 'overdue' | 'upcoming' | 'history';

interface SolutionStepView {
  stepNumber: number;
  expression: string;
  part?: string;
  caseLabel?: string;
}

interface SolutionPartView {
  part: string;
  title?: string;
  conclusion?: string;
  steps: SolutionStepView[];
}

interface SolutionLike {
  steps: SolutionStepView[];
  parts?: SolutionPartView[];
}

// Lời giải mới có "parts" (mỗi ý đánh số bước riêng). Bản ghi cũ chỉ có "steps" phẳng
// nên gom theo nhãn ý nếu có, nếu không thì giữ nguyên một nhóm.
function getSolutionParts(solution: SolutionLike): SolutionPartView[] {
  if (solution.parts && solution.parts.length > 0) return solution.parts;
  const groups = new Map<string, SolutionStepView[]>();
  for (const step of solution.steps) {
    const key = step.part ?? '';
    const list = groups.get(key);
    if (list) list.push(step);
    else groups.set(key, [step]);
  }
  return Array.from(groups, ([part, steps]) => ({ part, steps }));
}

export const ReviewView: React.FC<ReviewViewProps> = ({
  records,
  initialSelectedRecordId,
  preferredModel,
  onAiUsed,
  onCompleteReview,
  onOpenRecord,
}) => {
  const [queueTab, setQueueTab] = useState<QueueTab>('due_today');
  const [activeSessionId, setActiveSessionId] = useState<string | null>(
    initialSelectedRecordId || null
  );
  const [revealOldSolution, setRevealOldSolution] = useState(false);
  const [attemptText, setAttemptText] = useState('');
  const [attemptImage, setAttemptImage] = useState<string | null>(null);
  const [reflectionNote, setReflectionNote] = useState('');
  const [markingResult, setMarkingResult] = useState<MarkingResult | null>(null);
  const [markingLoading, setMarkingLoading] = useState(false);
  const [markingError, setMarkingError] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const activeRecords = useMemo(() => records.filter((r) => !r.archived), [records]);

  const buckets = useMemo(() => {
    const overdue: ErrorRecord[] = [];
    const dueToday: ErrorRecord[] = [];
    const upcoming: ErrorRecord[] = [];

    for (const r of activeRecords) {
      const b = getReviewBucket(r.reviewCard);
      if (b === 'overdue') overdue.push(r);
      else if (b === 'due_today') dueToday.push(r);
      else upcoming.push(r);
    }
    return { overdue, dueToday, upcoming };
  }, [activeRecords]);

  const allCompletedLogs = useMemo(() => {
    const items: Array<{
      recordId: string;
      recordTitle: string;
      subject: string;
      rating: ReviewRating;
      feedback: string;
      reviewedAt: string;
    }> = [];
    for (const r of activeRecords) {
      for (const log of r.reviewLogs) {
        items.push({
          recordId: r.id,
          recordTitle: r.title,
          subject: r.subject,
          rating: log.rating,
          feedback: log.feedback,
          reviewedAt: log.reviewedAt,
        });
      }
    }
    return items.sort(
      (a, b) => new Date(b.reviewedAt).getTime() - new Date(a.reviewedAt).getTime()
    );
  }, [activeRecords]);

  const activeRecord = activeSessionId
    ? activeRecords.find((r) => r.id === activeSessionId) || null
    : null;

  const startSession = (id: string) => {
    setActiveSessionId(id);
    setRevealOldSolution(false);
    setAttemptText('');
    setAttemptImage(null);
    setReflectionNote('');
    setMarkingResult(null);
    setMarkingError(null);
    setSessionNotice(null);
  };

  const handleImageSelect = async (files: FileList | null) => {
    if (!files || !files[0]) return;
    setMarkingError(null);
    try {
      const compressed = await compressImageFile(files[0]);
      setAttemptImage(compressed.dataUrl);
    } catch (err) {
      setMarkingError((err as Error).message || 'Không thể xử lý ảnh ôn tập.');
    }
  };

  const handleMarkWithGemini = async () => {
    if (!activeRecord) return;
    setMarkingError(null);
    if (!attemptText.trim() && !attemptImage) {
      setMarkingError('Vui lòng nhập lời giải hoặc tải ảnh bài làm trước khi nhờ Gemini AI chấm.');
      return;
    }
    setMarkingLoading(true);
    try {
      const solution = activeRecord.analysis?.correctSolution;
      const expectedKey =
        (solution
          ? getSolutionParts(solution)
              .flatMap((p) =>
                p.steps.map(
                  (st) =>
                    `${p.part ? `Ý ${p.part} - ` : ''}${st.caseLabel ? `${st.caseLabel} - ` : ''}Bước ${st.stepNumber}: ${st.expression}`
                )
              )
              .join('\n')
          : '') || activeRecord.teacherCorrectionText;
      const res = await markAttempt({
        questionPrompt: activeRecord.promptText || activeRecord.ocrText,
        expectedAnswerKey: expectedKey,
        originalErrorSummary: activeRecord.firstIncorrectStepSummary,
        submittedText: attemptText,
        preferredModel,
        images: attemptImage ? [{ dataUrl: attemptImage, label: 'Bài ôn tập' }] : [],
      });
      setMarkingResult(res);
    } catch (err) {
      setMarkingError((err as Error).message);
    } finally {
      setMarkingLoading(false);
      onAiUsed?.();
    }
  };

  const handleSubmitRating = (rating: ReviewRating) => {
    if (!activeRecord) return;
    const { intervalDays } = scheduleReview(activeRecord.reviewCard, rating);
    onCompleteReview(
      activeRecord.id,
      rating,
      attemptText,
      reflectionNote,
      markingResult || undefined
    );
    setActiveSessionId(null);
    setSessionNotice(
      `Đã ghi nhận lượt ôn tập cho "${activeRecord.title}". Lịch ôn tiếp theo sau ${intervalDays} ngày.`
    );
  };

  const currentList =
    queueTab === 'due_today'
      ? buckets.dueToday
      : queueTab === 'overdue'
        ? buckets.overdue
        : buckets.upcoming;

  return (
    <div className="space-y-6 min-w-0">
      <div className="pb-5 border-b border-[#E7E5D8]">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#173D24]">
          Ôn tập theo khoảng cách (FSRS)
        </h1>
        <p className="text-sm text-[#718071] mt-1">
          Thử tự giải lại trước khi xem lời giải cũ để kiểm chứng bạn thực sự đã khắc phục lỗi sai.
        </p>
      </div>

      {sessionNotice && (
        <div className="p-4 rounded-xl bg-[#47764B]/10 border border-[#47764B]/30 text-sm text-[#173D24] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#47764B] shrink-0" aria-hidden="true" />
          <span>{sessionNotice}</span>
        </div>
      )}

      {/* Active Review Session */}
      {activeRecord ? (
        <section className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-5 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E7E5D8]">
            <div className="min-w-0">
              <div className="text-xs font-medium text-[#3F7334]">
                {activeRecord.subject} · {activeRecord.topic}
              </div>
              <h2 className="font-display text-xl font-semibold text-[#173D24] mt-0.5 break-words">
                <MathText text={activeRecord.title} />
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setActiveSessionId(null)}
              className="text-xs font-medium text-[#718071] hover:text-[#23352A] cursor-pointer"
            >
              Thoát phiên ôn
            </button>
          </div>

          {/* Step 1: Question shown WITHOUT old solution */}
          <div className="p-4 rounded-xl bg-[#F1F4EA]/70 space-y-2">
            <div className="text-xs font-semibold text-[#718071]">
              Đề bài cần giải lại (đã ẩn lời giải cũ):
            </div>
            <div className="text-base font-medium text-[#173D24]">
              <MathText text={activeRecord.promptText || activeRecord.ocrText} />
            </div>
            {/* Chỉ hiện ảnh ĐỀ BÀI, không hiện ảnh bài làm hay đáp án cũ */}
            {activeRecord.attachments
              .filter((att) => att.kind === 'question')
              .map((att) => (
                <AttachmentImage
                  key={att.id}
                  src={att.dataUrl}
                  alt={att.fileName}
                  className="w-full max-h-[70vh] object-contain bg-white rounded-lg border border-[#E7E5D8]"
                />
              ))}
          </div>

          {/* Step 2: New Attempt */}
          <div className="space-y-3">
            <label
              htmlFor="review-attempt-text"
              className="block text-sm font-semibold text-[#173D24]"
            >
              Bài làm ôn tập của bạn
            </label>
            <textarea
              id="review-attempt-text"
              rows={4}
              value={attemptText}
              onChange={(e) => setAttemptText(e.target.value)}
              placeholder="Hãy tự viết lại các bước giải quan trọng hoặc tải ảnh bài làm..."
              className="w-full px-3.5 py-2.5 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E7E5D8] bg-[#F1F4EA] text-xs font-medium text-[#173D24] cursor-pointer">
                  <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Tải ảnh bài làm</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      void handleImageSelect(e.target.files);
                      e.target.value = '';
                    }}
                    className="sr-only"
                  />
                </label>
                {attemptImage && (
                  <span className="text-xs text-[#47764B]">Đã nén & đính kèm ảnh ôn tập</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRevealOldSolution((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E7E5D8] bg-[#FAFAEF] text-xs font-medium text-[#718071] hover:text-[#23352A] cursor-pointer"
                >
                  {revealOldSolution ? (
                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{revealOldSolution ? 'Ẩn lời giải cũ' : 'Xem lại lời giải cũ'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleMarkWithGemini()}
                  disabled={markingLoading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-xs font-semibold hover:bg-[#173D24] disabled:opacity-60 cursor-pointer"
                >
                  {markingLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{markingLoading ? 'Đang chấm...' : 'Chấm bài với Gemini AI'}</span>
                </button>
              </div>
            </div>

            <p className="text-[11px] text-[#718071]">
              Lưu ý quyền riêng tư: Tránh để lộ thông tin cá nhân trên ảnh khi gửi chấm bài qua Gemini AI Free Tier.
            </p>

            {markingError && (
              <div role="alert" className="text-xs text-[#B84B43]">
                {markingError}
              </div>
            )}
          </div>

          {/* Marking Feedback */}
          {markingResult && (
            <div className="p-5 rounded-xl bg-[#F1F4EA] border border-[#E7E5D8] space-y-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-[#173D24]">
                  Gemini AI chấm: {markingResult.score}/100
                </strong>
                <span className="text-xs text-[#3F7334] font-medium">
                  Gợi ý đánh giá:{' '}
                  {markingResult.suggestedRating === 'again'
                    ? 'Lại'
                    : markingResult.suggestedRating === 'hard'
                      ? 'Khó'
                      : markingResult.suggestedRating === 'good'
                        ? 'Tốt'
                        : 'Dễ'}
                </span>
              </div>
              <p className="text-xs">
                <strong>Đối chiếu với lỗi sai cũ:</strong>{' '}
                <MathText text={markingResult.comparisonWithOriginalError} />
              </p>
              <p className="text-xs">
                <strong>Nhận xét sửa lỗi:</strong>{' '}
                <MathText text={markingResult.repairGuidance} />
              </p>
            </div>
          )}

          {/* Optional Reveal of Old Solution */}
          {revealOldSolution && (
            <div className="p-5 rounded-xl bg-[#F7F6ED] border border-[#E7E5D8] space-y-3 text-sm">
              <div className="text-xs font-semibold text-[#B84B43]">
                Lỗi sai trước đây: <MathText text={activeRecord.firstIncorrectStepSummary} />
              </div>
              {activeRecord.analysis ? (
                <div className="space-y-4">
                  <div className="text-xs font-semibold text-[#173D24]">Các bước giải đúng:</div>
                  {getSolutionParts(activeRecord.analysis.correctSolution).map((p, pIdx) => (
                    <div key={pIdx} className="space-y-1.5">
                      {(p.part || p.title) && (
                        <div className="text-xs font-semibold text-[#3F7334]">
                          {p.part ? `Ý ${p.part}` : ''}
                          {p.part && p.title ? ': ' : ''}
                          {p.title ? <MathText text={p.title} /> : null}
                        </div>
                      )}
                      {p.steps.map((st, sIdx) => (
                        <React.Fragment key={`${pIdx}-${sIdx}`}>
                          {st.caseLabel && st.caseLabel !== p.steps[sIdx - 1]?.caseLabel && (
                            <div className="text-[11px] font-semibold text-[#718071] pt-1">
                              {st.caseLabel}
                            </div>
                          )}
                          <div className="text-xs">
                            <strong>Bước {st.stepNumber}:</strong> <MathText text={st.expression} />
                          </div>
                        </React.Fragment>
                      ))}
                      {p.conclusion && (
                        <div className="text-xs text-[#173D24]">
                          <strong>Kết luận{p.part ? ` ý ${p.part}` : ''}:</strong>{' '}
                          <MathText text={p.conclusion} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-[#718071]">
                  Đáp án tham chiếu:{' '}
                  {activeRecord.teacherCorrectionText ? (
                    <MathText text={activeRecord.teacherCorrectionText} />
                  ) : (
                    'Chưa có'
                  )}
                </div>
              )}
            </div>
          )}

          {/* Reflection & Rating */}
          <div className="pt-5 border-t border-[#E7E5D8] space-y-4">
            <div>
              <label htmlFor="review-reflection" className="block text-xs font-semibold text-[#173D24] mb-1">
                Câu hỏi phản tư ngắn: Điều gì giúp bạn không mắc lại lỗi cũ ở bài này?
              </label>
              <input
                id="review-reflection"
                type="text"
                value={reflectionNote}
                onChange={(e) => setReflectionNote(e.target.value)}
                placeholder="Ví dụ: Luôn kiểm tra dấu vế phải trước khi bình phương..."
                className="w-full px-3.5 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
              />
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#718071]">
                Đánh giá mức độ nắm vững để lên lịch ôn tiếp theo:
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(
                  [
                    { id: 'again', label: 'Lại', desc: 'Còn sai lớn / chưa hiểu' },
                    { id: 'hard', label: 'Khó', desc: 'Hiểu một phần, còn ngập ngừng' },
                    { id: 'good', label: 'Tốt', desc: 'Giải đúng, tự tin vừa đủ' },
                    { id: 'easy', label: 'Dễ', desc: 'Giải đúng và giải thích rõ' },
                  ] as const
                ).map((btn) => {
                  const preview = scheduleReview(activeRecord.reviewCard, btn.id);
                  return (
                    <button
                      key={btn.id}
                      type="button"
                      onClick={() => handleSubmitRating(btn.id)}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        markingResult?.suggestedRating === btn.id
                          ? 'bg-[#F1F4EA] border-[#245A2E]'
                          : 'bg-[#F7F6ED] border-[#E7E5D8] hover:bg-[#F1F4EA]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-sm font-semibold text-[#173D24]">
                        <span>{btn.label}</span>
                        <span className="font-mono text-xs text-[#3F7334] tabular-nums">
                          {preview.intervalDays} ngày
                        </span>
                      </div>
                      <div className="text-xs text-[#718071] mt-1">{btn.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      ) : (
        <>
          {/* Queue Tabs */}
          <div className="flex flex-wrap gap-1 p-1 bg-[#E9EDDF] rounded-lg max-w-full sm:w-fit">
            {(
              [
                { id: 'due_today', label: `Cần ôn hôm nay (${buckets.dueToday.length})` },
                { id: 'overdue', label: `Quá hạn (${buckets.overdue.length})` },
                { id: 'upcoming', label: `Sắp tới (${buckets.upcoming.length})` },
                { id: 'history', label: `Lịch sử đã ôn (${allCompletedLogs.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setQueueTab(t.id)}
                className={`px-3 py-2 rounded-md text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer ${
                  queueTab === t.id
                    ? 'bg-[#FAFAEF] text-[#173D24] shadow-xs'
                    : 'text-[#718071] hover:text-[#23352A]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {queueTab === 'history' ? (
            <div className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-5 sm:p-6">
              {allCompletedLogs.length === 0 ? (
                <p className="text-sm text-[#718071] text-center py-6">
                  Bạn chưa hoàn thành lượt ôn tập nào.
                </p>
              ) : (
                <ul className="divide-y divide-[#E7E5D8]">
                  {allCompletedLogs.map((item, idx) => (
                    <li key={idx} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenRecord(item.recordId)}
                          className="text-sm font-medium text-[#173D24] hover:underline cursor-pointer text-left"
                        >
                          <MathText text={item.recordTitle} />
                        </button>
                        <div className="text-xs text-[#718071] mt-0.5">
                          {item.subject} · <MathText text={item.feedback} />
                        </div>
                      </div>
                      <div className="text-xs text-[#718071] tabular-nums shrink-0">
                        {new Date(item.reviewedAt).toLocaleString('vi-VN')}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : currentList.length === 0 ? (
            <div className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-10 text-center text-sm text-[#718071]">
              Không có thẻ ôn tập nào trong mục này.
            </div>
          ) : (
            <div className="space-y-3">
              {currentList.map((rec) => (
                <div
                  key={rec.id}
                  className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#718071] mb-1">
                      <span className="font-medium text-[#3F7334]">{rec.subject}</span>
                      <span aria-hidden="true">·</span>
                      <span>{rec.topic}</span>
                      <span aria-hidden="true">·</span>
                      <StatusIndicator status={evaluateRecordStatus(rec)} />
                    </div>
                    <h3 className="font-display text-lg font-semibold text-[#173D24] break-words">
                      <MathText text={rec.title} />
                    </h3>
                    <div className="text-xs text-[#718071] mt-1 tabular-nums">
                      Hạn ôn: {new Date(rec.reviewCard.dueAt).toLocaleDateString('vi-VN')} · Độ ổn định:{' '}
                      {rec.reviewCard.stability} ngày
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => startSession(rec.id)}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-xs font-semibold hover:bg-[#173D24] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Bắt đầu ôn</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
