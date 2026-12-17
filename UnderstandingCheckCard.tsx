import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';
import { MathText } from './MathText';

export type UnderstandingStatus =
  | 'correct'
  | 'partially_correct'
  | 'incorrect'
  | 'unclear'
  | 'no_answer';

export interface UnderstandingCheckResult {
  status: UnderstandingStatus;
  studentAnswer: string;
  evaluation: string;
  understandingLevel: 'none' | 'low' | 'medium' | 'high';
  correctAnswer: string;
  explanation: string;
  rebuttal: string;
  missingPoints: string[];
  keyKnowledge: string[];
  followUpQuestion: string;
  graded: boolean;
}

interface UnderstandingCheckCardProps {
  question: string;
  hint?: string;
  /** Gọi API chấm. Phải ném lỗi (reject) khi API lỗi, không được trả kết quả giả. */
  onSubmit: (answer: string) => Promise<UnderstandingCheckResult>;
}

const STATUS_UI: Record<Exclude<UnderstandingStatus, 'no_answer'>, { label: string; cls: string }> = {
  correct: { label: 'Đúng và đầy đủ', cls: 'bg-[#47764B]/10 border-[#47764B]/40 text-[#173D24]' },
  partially_correct: { label: 'Đúng một phần', cls: 'bg-[#C98A1B]/10 border-[#C98A1B]/40 text-[#7A5410]' },
  incorrect: { label: 'Chưa đúng', cls: 'bg-[#B84B43]/10 border-[#B84B43]/40 text-[#B84B43]' },
  unclear: { label: 'Câu trả lời chưa rõ nghĩa', cls: 'bg-[#E9EDDF] border-[#E7E5D8] text-[#23352A]' },
};
const LEVEL_LABEL = { none: '—', low: 'Thấp', medium: 'Trung bình', high: 'Cao' } as const;

type Phase = 'idle' | 'loading' | 'graded' | 'error';

export const UnderstandingCheckCard: React.FC<UnderstandingCheckCardProps> = ({
  question,
  hint,
  onSubmit,
}) => {
  const [answer, setAnswer] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [result, setResult] = useState<UnderstandingCheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [missingAnswer, setMissingAnswer] = useState(false);

  const submit = async () => {
    if (phase === 'loading') return; // tránh bấm nhiều lần
    if (!answer.trim()) {
      setMissingAnswer(true); // thiếu dữ liệu: không gọi API, không tự chấm
      return;
    }
    setMissingAnswer(false);
    setError(null);
    setPhase('loading');
    try {
      const res = await onSubmit(answer);
      if (!res || !res.graded || res.status === 'no_answer') {
        throw new Error('Chưa nhận được kết quả chấm hợp lệ. Vui lòng thử lại.');
      }
      setResult(res);
      setPhase('graded');
    } catch (err) {
      // Giữ nguyên câu trả lời để thử lại; tuyệt đối không hiển thị kết quả giả.
      setError((err as Error).message || 'Không thể chấm câu trả lời.');
      setPhase('error');
    }
  };

  const ui = result && result.status !== 'no_answer' ? STATUS_UI[result.status] : null;

  return (
    <div className="space-y-3 p-4 rounded-xl bg-[#FAFAEF] border border-[#E7E5D8]">
      <div className="text-sm font-medium text-[#173D24]">
        <MathText text={question} />
      </div>
      {hint && phase !== 'graded' && (
        <div className="text-xs text-[#718071]">
          Gợi ý: <MathText text={hint} />
        </div>
      )}

      <textarea
        rows={3}
        value={answer}
        disabled={phase === 'loading'}
        onChange={(e) => {
          setAnswer(e.target.value);
          if (missingAnswer) setMissingAnswer(false);
        }}
        placeholder="Viết câu trả lời của bạn..."
        aria-label="Câu trả lời kiểm tra hiểu bài"
        className="w-full px-3.5 py-2.5 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg disabled:opacity-60"
      />

      {missingAnswer && (
        <div role="alert" className="text-xs text-[#B84B43]">
          Hãy nhập câu trả lời trước khi nhấn Trả lời kiểm tra.
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void submit()}
          disabled={phase === 'loading'}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-xs font-semibold hover:bg-[#173D24] disabled:opacity-60 cursor-pointer"
        >
          {phase === 'loading' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span>{phase === 'loading' ? 'Đang kiểm tra...' : 'Trả lời kiểm tra'}</span>
        </button>
        {phase === 'graded' && (
          <button
            type="button"
            onClick={() => setPhase('idle')}
            className="text-xs font-medium text-[#718071] hover:text-[#23352A] cursor-pointer"
          >
            Sửa câu trả lời và chấm lại
          </button>
        )}
      </div>

      {phase === 'error' && (
        <div role="alert" className="flex items-start gap-2 p-3 rounded-lg bg-[#B84B43]/10 text-xs text-[#B84B43]">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <div>{error}</div>
            <button type="button" onClick={() => void submit()} className="font-semibold underline cursor-pointer">
              Thử lại
            </button>
          </div>
        </div>
      )}

      {phase === 'graded' && result && ui && (
        <div className="space-y-3 text-sm" aria-live="polite">
          <section className={`p-3 rounded-lg border space-y-1 ${ui.cls}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong>{ui.label}</strong>
              <span className="text-xs">Mức độ hiểu bài: {LEVEL_LABEL[result.understandingLevel]}</span>
            </div>
            <div className="text-xs">
              <strong>Câu trả lời của bạn:</strong> <MathText text={result.studentAnswer} />
            </div>
            <div className="text-xs">
              <MathText text={result.evaluation} />
            </div>
          </section>

          <section className="space-y-1">
            <div className="text-xs font-semibold text-[#173D24]">Đáp án chuẩn</div>
            <div className="text-sm"><MathText text={result.correctAnswer} /></div>
          </section>

          <section className="space-y-1">
            <div className="text-xs font-semibold text-[#173D24]">Giải thích</div>
            <div className="text-sm"><MathText text={result.explanation} /></div>
          </section>

          <section className="space-y-1">
            <div className="text-xs font-semibold text-[#173D24]">
              {result.status === 'correct' ? 'Điểm đúng trong câu trả lời' : 'Phản biện câu trả lời'}
            </div>
            <div className="text-sm"><MathText text={result.rebuttal} /></div>
            {result.missingPoints.length > 0 && (
              <ul className="list-disc pl-5 text-xs text-[#23352A] space-y-0.5">
                {result.missingPoints.map((m, i) => (
                  <li key={i}><MathText text={m} /></li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-1">
            <div className="text-xs font-semibold text-[#173D24]">Kiến thức cần ghi nhớ</div>
            <ul className="list-disc pl-5 text-xs text-[#23352A] space-y-0.5">
              {result.keyKnowledge.map((k, i) => (
                <li key={i}><MathText text={k} /></li>
              ))}
            </ul>
          </section>

          {result.followUpQuestion && (
            <section className="text-xs text-[#3F7334]">
              <strong>Câu hỏi mở rộng:</strong> <MathText text={result.followUpQuestion} />
            </section>
          )}
        </div>
      )}
    </div>
  );
};
