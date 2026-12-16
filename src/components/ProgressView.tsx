import React from 'react';
import { ArrowRight } from 'lucide-react';
import type { ErrorRecord } from '../types/sen';
import { computeProgressMetrics, ERROR_CATEGORY_LABELS } from '../utils/notebookLogic';

interface ProgressViewProps {
  records: ErrorRecord[];
  onDrillDownSubject: (subject: string) => void;
}

export const ProgressView: React.FC<ProgressViewProps> = ({
  records,
  onDrillDownSubject,
}) => {
  const metrics = computeProgressMetrics(records);

  return (
    <div className="space-y-8">
      <div className="pb-5 border-b border-[#E7E5D8]">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#173D24]">
          Tiến bộ học tập
        </h1>
        <p className="text-sm text-[#718071] mt-1">
          Theo dõi sự chuyển biến từ chỗ mới đọc giải thích sang thực sự chứng minh làm chủ qua bài tập và ôn tập.
        </p>
      </div>

      {/* Key Metrics */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-5">
          <div className="text-xs font-medium text-[#718071]">Đã đọc giải thích</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#3F7334] tabular-nums">
            {metrics.readOnlyCount}
          </div>
          <div className="mt-1 text-xs text-[#718071]">Cần luyện tập thêm để xác thực</div>
        </div>

        <div className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-5">
          <div className="text-xs font-medium text-[#718071]">Đã chứng minh làm chủ</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#47764B] tabular-nums">
            {metrics.demonstratedMasteryCount}
          </div>
          <div className="mt-1 text-xs text-[#718071]">
            Đạt ôn tập FSRS & bài tập vận dụng
          </div>
        </div>

        <div className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-5">
          <div className="text-xs font-medium text-[#718071]">Độ chính xác khi ôn tập</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#173D24] tabular-nums">
            {metrics.reviewAccuracyPercent !== null ? `${metrics.reviewAccuracyPercent}%` : '—'}
          </div>
          <div className="mt-1 text-xs text-[#718071]">
            Trên tổng số {metrics.totalReviewAttempts} lượt ôn
          </div>
        </div>

        <div className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-5">
          <div className="text-xs font-medium text-[#718071]">Lỗi đang tích cực xử lý</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#23352A] tabular-nums">
            {metrics.learningCount}
          </div>
          <div className="mt-1 text-xs text-[#718071]">
            Tổng bản ghi hoạt động: {metrics.totalActive}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Subject Mastery Breakdown (Clickable Drill-down) */}
        <section className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold text-[#173D24]">
            Phân bố theo môn học
          </h2>
          {metrics.bySubject.length === 0 ? (
            <p className="text-sm text-[#718071]">Chưa có dữ liệu môn học.</p>
          ) : (
            <div className="space-y-4">
              {metrics.bySubject.map((item) => {
                const ratio = item.total > 0 ? Math.round((item.mastered / item.total) * 100) : 0;
                return (
                  <div key={item.subject} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <button
                        type="button"
                        onClick={() => onDrillDownSubject(item.subject)}
                        className="inline-flex items-center gap-1.5 font-medium text-[#173D24] hover:text-[#245A2E] cursor-pointer"
                      >
                        <span>{item.subject}</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <span className="text-xs text-[#718071] tabular-nums">
                        {item.mastered}/{item.total} làm chủ ({ratio}%)
                      </span>
                    </div>
                    <div className="w-full h-2.5 bg-[#E9EDDF] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#3F7334] rounded-full"
                        style={{ width: `${ratio}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Recurring Root Causes */}
        <section className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold text-[#173D24]">
            Nguyên nhân gốc rễ lặp lại nhiều nhất
          </h2>
          {metrics.byCategory.length === 0 ? (
            <p className="text-sm text-[#718071]">Chưa có dữ liệu nguyên nhân.</p>
          ) : (
            <div className="space-y-3">
              {metrics.byCategory.map((item) => {
                const pct =
                  metrics.totalActive > 0
                    ? Math.round((item.count / metrics.totalActive) * 100)
                    : 0;
                return (
                  <div key={item.category} className="space-y-1">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-[#23352A]">
                        {ERROR_CATEGORY_LABELS[item.category]}
                      </span>
                      <span className="font-mono text-xs text-[#718071] tabular-nums">
                        {item.count} bài ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-2 bg-[#E9EDDF] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#B98532] rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Recurring Topics */}
      <section className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-6 space-y-4">
        <h2 className="font-display text-lg font-semibold text-[#173D24]">
          Chủ đề có tần suất sai cao
        </h2>
        {metrics.recurringTopics.length === 0 ? (
          <p className="text-sm text-[#718071]">Chưa có chủ đề nào được ghi nhận.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-[#E7E5D8] text-xs text-[#718071]">
                  <th className="py-2.5 pr-4">Môn học</th>
                  <th className="py-2.5 pr-4">Chủ đề</th>
                  <th className="py-2.5 pr-4 text-right">Số thẻ lỗi</th>
                  <th className="py-2.5 text-right">Tổng lượt lặp lại</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5D8]">
                {metrics.recurringTopics.map((t, idx) => (
                  <tr key={idx}>
                    <td className="py-2.5 pr-4 font-medium text-[#3F7334]">{t.subject}</td>
                    <td className="py-2.5 pr-4 text-[#23352A]">{t.topic}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums">{t.count}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{t.reoccurrences}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
