import React, { useState } from 'react';
import { ArrowLeft, ImagePlus, Info, Loader2, Sparkles, Trash2 } from 'lucide-react';
import type { Attachment, AttachmentKind, ErrorRecord, GeminiModelId, SubjectConfig } from '../types/sen';
import { suggestMetadata } from '../services/geminiClient';
import { compressImageFile } from '../utils/imageCompression';
import { getLocalDateString } from '../utils/notebookLogic';
import { AttachmentImage } from './AttachmentImage';

interface AddMistakeViewProps {
  subjects: SubjectConfig[];
  preferredModel?: GeminiModelId;
  onAiUsed?: () => void;
  onCancel: () => void;
  onSaveRecord: (record: ErrorRecord, analyzeImmediately: boolean) => Promise<void>;
}

export const AddMistakeView: React.FC<AddMistakeViewProps> = ({
  subjects,
  preferredModel,
  onAiUsed,
  onCancel,
  onSaveRecord,
}) => {
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState(subjects[0]?.name || 'Toán học');
  const [topic, setTopic] = useState('');
  const [promptText, setPromptText] = useState('');
  const [learnerAttemptText, setLearnerAttemptText] = useState('');
  const [teacherCorrectionText, setTeacherCorrectionText] = useState('');
  const [learnerReflection, setLearnerReflection] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [originalAttemptDate, setOriginalAttemptDate] = useState(() => getLocalDateString());
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [suggestNote, setSuggestNote] = useState<string | null>(null);

  const selectedSubjectConfig = subjects.find((s) => s.name === subject);

  const handleFileUpload = async (kind: AttachmentKind, files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadError(null);
    setCompressing(true);

    try {
      for (const file of Array.from(files)) {
        try {
          const compressed = await compressImageFile(file);
          setAttachments((prev) => [
            ...prev,
            {
              id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              kind,
              dataUrl: compressed.dataUrl,
              mimeType: compressed.mimeType,
              fileName: file.name,
              sizeBytes: compressed.sizeBytes,
              createdAt: new Date().toISOString(),
            },
          ]);
        } catch (err) {
          setUploadError((err as Error).message || `Không thể xử lý ảnh "${file.name}".`);
        }
      }
    } finally {
      setCompressing(false);
    }
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  const handleGeminiSuggest = async () => {
    setValidationError(null);
    setSuggestNote(null);
    const hasQuestionImg = attachments.some((a) => a.kind === 'question');
    if (!promptText.trim() && !hasQuestionImg) {
      setValidationError(
        'Vui lòng nhập nội dung đề bài hoặc tải ảnh đề bài lên trước khi nhờ Gemini AI gợi ý.'
      );
      return;
    }

    setSuggestLoading(true);
    try {
      const res = await suggestMetadata({
        promptText,
        learnerAttemptText,
        availableSubjects: subjects.map((s) => s.name),
        preferredModel,
        images: attachments.map((a) => ({
          dataUrl: a.dataUrl,
          label: a.kind === 'question' ? 'Đề bài' : a.kind === 'attempt' ? 'Bài làm' : 'Đáp án sửa',
        })),
      });
      if (res.title && !title.trim()) setTitle(res.title);
      if (res.subject && subjects.some((s) => s.name === res.subject)) setSubject(res.subject);
      if (res.topic) setTopic(res.topic);
      if (res.extractedPromptText && !promptText.trim()) setPromptText(res.extractedPromptText);
      if (res.extractedAttemptText && !learnerAttemptText.trim()) {
        setLearnerAttemptText(res.extractedAttemptText);
      }
      if (res.ocrConfidenceNote) setSuggestNote(res.ocrConfidenceNote);
    } catch (err) {
      setValidationError((err as Error).message);
    } finally {
      setSuggestLoading(false);
      onAiUsed?.();
    }
  };

  const validateAndBuild = async (analyzeImmediately: boolean) => {
    if (saving || compressing) return;
    setValidationError(null);
    const hasQuestionImg = attachments.some((a) => a.kind === 'question');
    const hasAttemptImg = attachments.some((a) => a.kind === 'attempt');

    if (!promptText.trim() && !hasQuestionImg) {
      setValidationError('Bắt buộc phải nhập đề bài hoặc tải lên ảnh chụp đề bài.');
      return;
    }
    if (!learnerAttemptText.trim() && !hasAttemptImg) {
      setValidationError('Bắt buộc phải nhập bài làm của bạn hoặc tải ảnh bài làm.');
      return;
    }
    if (!subject.trim()) {
      setValidationError('Vui lòng chọn môn học.');
      return;
    }

    const nowIso = new Date().toISOString();
    const derivedTitle =
      title.trim() ||
      promptText
        .trim()
        .replace(/\$+/g, '')
        .replace(/\\(sqrt|frac|log|sin|cos|tan|le|ge|neq|Leftrightarrow|Rightarrow)/g, '$1')
        .replace(/\\/g, '')
        .slice(0, 65) ||
      `Lỗi sai môn ${subject}`;

    const record: ErrorRecord = {
      id: `err-${Date.now()}`,
      title: derivedTitle,
      subject,
      topic: topic.trim() || 'Chưa phân loại',
      promptText: promptText.trim(),
      ocrText: promptText.trim(),
      learnerAttemptText: learnerAttemptText.trim(),
      teacherCorrectionText: teacherCorrectionText.trim(),
      learnerReflection: learnerReflection.trim(),
      tags: tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      status: 'new',
      errorCategory: 'conceptual',
      rootCause: 'Đang chờ phân tích với Gemini AI',
      firstIncorrectStepSummary: 'Chưa xác định',
      reoccurrenceCount: 1,
      hasReadExplanation: false,
      attachments,
      exerciseAttempts: [],
      understandingResponses: [],
      reviewCard: {
        dueAt: nowIso,
        stability: 1,
        difficulty: 5,
        reps: 0,
        lapses: 0,
        state: 'new',
      },
      reviewLogs: [],
      confirmedHypotheses: [],
      archived: false,
      originalAttemptDate,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    setSaving(true);
    try {
      await onSaveRecord(record, analyzeImmediately);
    } catch (err) {
      setValidationError(
        (err as Error).message || 'Không thể lưu bản ghi lên máy chủ. Dữ liệu biểu mẫu vẫn được giữ nguyên để bạn thử lại.'
      );
    } finally {
      setSaving(false);
    }
  };

  const renderImageDropZone = (kind: AttachmentKind, label: string, inputId: string) => {
    const kindAttachments = attachments.filter((a) => a.kind === kind);
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#718071]">{label}</span>
          <label
            htmlFor={inputId}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E7E5D8] bg-[#F1F4EA] text-xs font-medium text-[#173D24] hover:bg-[#E9EDDF] cursor-pointer"
          >
            <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{compressing ? 'Đang nén ảnh...' : 'Tải ảnh lên'}</span>
            <input
              id={inputId}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              onChange={(e) => {
                void handleFileUpload(kind, e.target.files);
                e.target.value = '';
              }}
              className="sr-only"
            />
          </label>
        </div>
        {kindAttachments.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
            {kindAttachments.map((att) => (
              <div
                key={att.id}
                className="relative border border-[#E7E5D8] rounded-lg overflow-hidden bg-[#F7F6ED]"
              >
                <AttachmentImage
                  src={att.dataUrl}
                  alt={att.fileName}
                  className="w-full h-28 object-cover"
                />
                <div className="px-2 py-1.5 flex items-center justify-between gap-2 text-xs">
                  <span className="truncate text-[#718071]">{att.fileName}</span>
                  <button
                    type="button"
                    onClick={() => removeAttachment(att.id)}
                    aria-label={`Xóa ảnh ${att.fileName}`}
                    className="text-[#B84B43] hover:underline shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-4 pb-5 border-b border-[#E7E5D8]">
        <div>
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#718071] hover:text-[#23352A] mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Quay lại</span>
          </button>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#173D24]">
            Thêm lỗi sai mới
          </h1>
          <p className="text-sm text-[#718071] mt-1">
            Ghi lại đề bài, bài làm ban đầu của bạn và để Gemini AI tìm bước sai đầu tiên.
          </p>
        </div>
      </div>

      {validationError && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-[#B84B43]/10 border border-[#B84B43]/30 text-sm text-[#B84B43]"
        >
          {validationError}
        </div>
      )}

      {uploadError && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-[#B84B43]/10 border border-[#B84B43]/30 text-sm text-[#B84B43]"
        >
          {uploadError}
        </div>
      )}

      {suggestNote && (
        <div className="p-4 rounded-xl bg-[#F1F4EA] border border-[#E7E5D8] text-sm text-[#173D24]">
          <strong>Ghi chú đọc ảnh từ Gemini AI:</strong> {suggestNote}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void validateAndBuild(true);
        }}
        className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-5 sm:p-6 space-y-6"
      >
        <div className="p-3 rounded-lg bg-[#F1F4EA] border border-[#E7E5D8] text-xs text-[#23352A]/85 flex items-start gap-2">
          <Info className="w-4 h-4 text-[#245A2E] shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            <strong>Lưu ý quyền riêng tư ảnh chụp:</strong> Ảnh tải lên sẽ được tự động nén gọn trước khi lưu. Khi bạn bấm phân tích bằng Gemini AI Free Tier, tránh chụp kèm thông tin cá nhân nhạy cảm (tên trường, số báo danh, số điện thoại).
          </span>
        </div>

        {/* Question Section */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="add-prompt" className="block text-sm font-semibold text-[#173D24]">
              1. Đề bài <span className="text-[#B84B43]">*</span>
            </label>
            <button
              type="button"
              onClick={handleGeminiSuggest}
              disabled={suggestLoading || saving}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#245A2E] hover:text-[#173D24] disabled:opacity-50 cursor-pointer"
            >
              {suggestLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Gợi ý môn, chủ đề & đọc chữ bằng Gemini AI</span>
            </button>
          </div>
          <textarea
            id="add-prompt"
            rows={3}
            value={promptText}
            onChange={(e) => setPromptText(e.target.value)}
            placeholder="Nhập hoặc dán đề bài (hỗ trợ công thức LaTeX trong dấu $...$, ví dụ $\sqrt{x-1} > x-3$)..."
            className="w-full px-3.5 py-2.5 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg focus:outline-none focus:border-[#245A2E]"
          />
          {renderImageDropZone('question', 'Hoặc tải ảnh chụp đề bài (PNG, JPG, WEBP)', 'upload-question')}
        </div>

        {/* Attempt Section */}
        <div className="space-y-3 pt-5 border-t border-[#E7E5D8]">
          <label htmlFor="add-attempt" className="block text-sm font-semibold text-[#173D24]">
            2. Bài làm ban đầu của bạn <span className="text-[#B84B43]">*</span>
          </label>
          <textarea
            id="add-attempt"
            rows={4}
            value={learnerAttemptText}
            onChange={(e) => setLearnerAttemptText(e.target.value)}
            placeholder="Ghi lại các bước bạn đã giải sai hoặc tải ảnh chụp bài làm..."
            className="w-full px-3.5 py-2.5 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg focus:outline-none focus:border-[#245A2E]"
          />
          {renderImageDropZone('attempt', 'Hoặc tải ảnh chụp bài làm của bạn', 'upload-attempt')}
        </div>

        {/* Metadata Section */}
        <div className="space-y-4 pt-5 border-t border-[#E7E5D8]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="add-subject" className="block text-sm font-semibold text-[#173D24] mb-1.5">
                3. Môn học <span className="text-[#B84B43]">*</span>
              </label>
              <select
                id="add-subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg focus:outline-none focus:border-[#245A2E]"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="add-topic" className="block text-sm font-semibold text-[#173D24] mb-1.5">
                Chủ đề (tùy chọn)
              </label>
              <input
                id="add-topic"
                type="text"
                list="topic-suggestions"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Ví dụ: Bất phương trình, Đạo hàm..."
                className="w-full px-3.5 py-2.5 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg focus:outline-none focus:border-[#245A2E]"
              />
              <datalist id="topic-suggestions">
                {selectedSubjectConfig?.topics.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </div>
          </div>

          <div>
            <label htmlFor="add-title" className="block text-sm font-medium text-[#23352A] mb-1.5">
              Tiêu đề ngắn gọn (tùy chọn — tự tạo từ đề bài nếu bỏ trống)
            </label>
            <input
              id="add-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Quên xét dấu vế phải khi bình phương hai vế"
              className="w-full px-3.5 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg focus:outline-none focus:border-[#245A2E]"
            />
          </div>
        </div>

        {/* Optional Reflection & Correction */}
        <div className="space-y-4 pt-5 border-t border-[#E7E5D8]">
          <div>
            <label htmlFor="add-reflection" className="block text-sm font-medium text-[#23352A] mb-1.5">
              Lúc làm bài bạn đã nghĩ gì? (tùy chọn)
            </label>
            <input
              id="add-reflection"
              type="text"
              value={learnerReflection}
              onChange={(e) => setLearnerReflection(e.target.value)}
              placeholder="Ví dụ: Mình tưởng cứ đặt x >= 1 là bình phương được ngay..."
              className="w-full px-3.5 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg focus:outline-none focus:border-[#245A2E]"
            />
          </div>

          <div>
            <label htmlFor="add-correction" className="block text-sm font-medium text-[#23352A] mb-1.5">
              Đáp án đúng hoặc lời sửa của giáo viên (tùy chọn)
            </label>
            <textarea
              id="add-correction"
              rows={2}
              value={teacherCorrectionText}
              onChange={(e) => setTeacherCorrectionText(e.target.value)}
              placeholder="Ghi chú đáp án chuẩn nếu bạn đã biết..."
              className="w-full px-3.5 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg focus:outline-none focus:border-[#245A2E]"
            />
            <div className="mt-2">
              {renderImageDropZone('correction', 'Ảnh đáp án / bài sửa (tùy chọn)', 'upload-correction')}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="add-tags" className="block text-sm font-medium text-[#23352A] mb-1.5">
                Thẻ ghi nhớ (cách nhau bằng dấu phẩy)
              </label>
              <input
                id="add-tags"
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="căn thức, điều kiện, trắc nghiệm"
                className="w-full px-3.5 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="add-date" className="block text-sm font-medium text-[#23352A] mb-1.5">
                Ngày làm bài gốc
              </label>
              <input
                id="add-date"
                type="date"
                value={originalAttemptDate}
                onChange={(e) => setOriginalAttemptDate(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg tabular-nums"
              />
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="pt-5 border-t border-[#E7E5D8] flex flex-col sm:flex-row sm:items-center justify-end gap-3">
          <button
            type="button"
            disabled={saving || compressing}
            onClick={() => void validateAndBuild(false)}
            className="px-4 py-2.5 rounded-lg border border-[#E7E5D8] bg-[#F1F4EA] text-sm font-semibold text-[#173D24] hover:bg-[#E9EDDF] disabled:opacity-60 cursor-pointer min-h-[44px]"
          >
            {saving ? 'Đang lưu...' : 'Lưu lại để phân tích sau'}
          </button>
          <button
            type="submit"
            disabled={saving || compressing}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-sm font-semibold hover:bg-[#173D24] disabled:opacity-60 cursor-pointer min-h-[44px]"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{saving ? 'Đang lưu...' : 'Lưu & Phân tích với Gemini AI'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
