import React, { useState } from 'react';
import { ArrowRight, BookOpen, Compass, Plus, RotateCw } from 'lucide-react';
import type { ErrorRecord, NavSection } from '../types/sen';
import { computeProgressMetrics, ERROR_CATEGORY_LABELS } from '../utils/notebookLogic';
import { evaluateRecordStatus, isDueForReview } from '../utils/fsrs';
import { MathText } from './MathText';
import { StatusIndicator } from './StatusIndicator';

interface DashboardViewProps {
  displayName: string;
  records: ErrorRecord[];
  welcomeNotice?: string | null;
  hasLegacyLocal?: boolean;
  onNavigate: (nav: NavSection) => void;
  onOpenRecord: (id: string) => void;
  onStartReview: (id?: string) => void;
  onSeedDemo?: (mode: 'merge' | 'replace') => Promise<void>;
  onImportLegacyLocal?: (mode: 'merge' | 'replace') => Promise<void>;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  displayName,
  records,
  welcomeNotice,
  hasLegacyLocal,
  onNavigate,
  onOpenRecord,
  onStartReview,
  onSeedDemo,
  onImportLegacyLocal,
}) => {
  const [confirmLegacyMode, setConfirmLegacyMode] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const metrics = computeProgressMetrics(records);
  const activeRecords = records.filter((r) => !r.archived);
  const dueTodayTotal = metrics.dueTodayCount + metrics.overdueCount;

  const dueList = activeRecords
    .filter((r) => isDueForReview(r.reviewCard))
    .sort((a, b) => new Date(a.reviewCard.dueAt).getTime() - new Date(b.reviewCard.dueAt).getTime())
    .slice(0, 5);

  const recentList = [...activeRecords]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 5);

  const handleSeedClick = async () => {
    if (!onSeedDemo || busyAction) return;
    setActionError(null);
    setBusyAction(true);
    try {
      await onSeedDemo('merge');
    } catch (err) {
      setActionError((err as Error).message || 'Không thể nạp bài mẫu.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleLegacyImport = async (mode: 'merge' | 'replace') => {
    if (!onImportLegacyLocal || busyAction) return;
    setActionError(null);
    setBusyAction(true);
    try {
      await onImportLegacyLocal(mode);
      setConfirmLegacyMode(false);
    } catch (err) {
      setActionError((err as Error).message || 'Không thể nhập dữ liệu cũ.');
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="space-y-8">
      {welcomeNotice && (
        <div
          role="status"
          className="p-4 rounded-xl bg-[#47764B]/10 border border-[#47764B]/30 text-sm text-[#173D24]"
        >
          {welcomeNotice}
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-[#B84B43]/10 border border-[#B84B43]/30 text-sm text-[#B84B43]"
        >
          {actionError}
        </div>
      )}

      {hasLegacyLocal && onImportLegacyLocal && (
        <div className="p-4 rounded-xl bg-[#F1F4EA] border border-[#E7E5D8] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-sm text-[#23352A]">
              Phát hiện dữ liệu sổ tay cũ trên trình duyệt này. Bạn có muốn chuyển vào tài khoản cá nhân hiện tại không?
            </div>
            {!confirmLegacyMode && (
              <button
                type="button"
                onClick={() => setConfirmLegacyMode(true)}
                className="px-4 py-2 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Nhập dữ liệu cũ vào tài khoản
              </button>
            )}
          </div>
          {confirmLegacyMode && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E7E5D8]">
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleLegacyImport('merge')}
                className="px-3.5 py-1.5 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                Gộp vào sổ tay hiện tại
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleLegacyImport('replace')}
                className="px-3.5 py-1.5 rounded-lg border border-[#B84B43]/40 bg-[#B84B43]/10 text-[#B84B43] text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                Thay thế toàn bộ dữ liệu cũ
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => setConfirmLegacyMode(false)}
                className="px-3 py-1.5 rounded-lg bg-[#FAFAEF] border border-[#E7E5D8] text-xs font-medium cursor-pointer"
              >
                Hủy
              </button>
            </div>
          )}
        </div>
      )}

      {/* Header & Single Prominent Primary Action */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#E7E5D8]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#173D24] tracking-tight">
            Chào {displayName}, hôm nay mình gỡ rối câu nào?
          </h1>
          <p className="text-sm text-[#718071] mt-1.5">
            Hiểu tận gốc – Tư duy đúng – Tiến bộ bền vững.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('add')}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-sm font-semibold hover:bg-[#173D24] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
        >
          <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Thêm lỗi sai</span>
        </button>
      </section>

      {activeRecords.length === 0 ? (
        <section className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-8 sm:p-12 text-center max-w-2xl mx-auto">
          <BookOpen className="w-10 h-10 text-[#3F7334] mx-auto mb-4" aria-hidden="true" />
          <h2 className="font-display text-xl font-semibold text-[#173D24]">
            Sổ tay riêng của bạn đã sẵn sàng
          </h2>
          <p className="text-sm text-[#718071] mt-2 leading-relaxed">
            Hãy thêm lỗi sai đầu tiên để bắt đầu biến nó thành kiến thức bền vững cùng Gemini AI, hoặc nạp nhanh 3 bài mẫu để trải nghiệm.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('add')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-sm font-semibold hover:bg-[#173D24] transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Thêm lỗi sai đầu tiên</span>
            </button>
            {onSeedDemo && (
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleSeedClick()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#E7E5D8] bg-[#F1F4EA] text-[#173D24] text-sm font-semibold hover:bg-[#E9EDDF] transition-colors cursor-pointer disabled:opacity-60"
              >
                <span>{busyAction ? 'Đang nạp...' : 'Nạp 3 bài mẫu để trải nghiệm'}</span>
              </button>
            )}
          </div>
        </section>
      ) : (
        <>
          {/* Four Compact Summary Cards */}
          <section aria-label="Tóm tắt sổ tay" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-5">
              <div className="text-xs font-medium text-[#718071]">Tổng lỗi sai</div>
              <div className="mt-2 font-mono text-2xl font-semibold text-[#173D24] tabular-nums">
                {metrics.totalActive}
              </div>
              <div className="mt-1 text-xs text-[#718071]">Bản ghi đang theo dõi</div>
            </div>

            <div className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-5">
              <div className="text-xs font-medium text-[#718071]">Cần ôn hôm nay</div>
              <div className="mt-2 font-mono text-2xl font-semibold text-[#B98532] tabular-nums">
                {dueTodayTotal}
              </div>
              <div className="mt-1 text-xs text-[#718071]">
                {metrics.overdueCount > 0 ? `${metrics.overdueCount} bài quá hạn` : 'Đúng lịch ôn tập'}
              </div>
            </div>

            <div className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-5">
              <div className="text-xs font-medium text-[#718071]">Đang học</div>
              <div className="mt-2 font-mono text-2xl font-semibold text-[#3F7334] tabular-nums">
                {metrics.learningCount}
              </div>
              <div className="mt-1 text-xs text-[#718071]">Cần luyện thêm bài tập</div>
            </div>

            <div className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-5">
              <div className="text-xs font-medium text-[#718071]">Đã làm chủ</div>
              <div className="mt-2 font-mono text-2xl font-semibold text-[#47764B] tabular-nums">
                {metrics.masteredCount}
              </div>
              <div className="mt-1 text-xs text-[#718071]">Đã kiểm chứng qua ôn tập</div>
            </div>
          </section>

          {/* Today's Review & Recently Added */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Today's Review */}
            <section className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-6 flex flex-col">
              <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#E7E5D8]">
                <h2 className="font-display text-lg font-semibold text-[#173D24]">
                  Cần ôn hôm nay
                </h2>
                <button
                  type="button"
                  onClick={() => onStartReview()}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#245A2E] hover:text-[#173D24] whitespace-nowrap cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Bắt đầu ôn tập</span>
                </button>
              </div>

              {dueList.length === 0 ? (
                <div className="py-8 text-center text-sm text-[#718071]">
                  Hôm nay bạn không còn thẻ ôn tập đến hạn. Tuyệt vời!
                </div>
              ) : (
                <ul className="divide-y divide-[#E7E5D8]">
                  {dueList.map((rec) => (
                    <li key={rec.id} className="py-3.5 flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenRecord(rec.id)}
                          className="text-left text-sm font-medium text-[#23352A] hover:text-[#245A2E] line-clamp-1 cursor-pointer"
                        >
                          <MathText text={rec.title} />
                        </button>
                        <div className="mt-1 text-xs text-[#718071] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span>{rec.subject}</span>
                          <span aria-hidden="true">·</span>
                          <span>{rec.topic || 'Chưa phân chủ đề'}</span>
                          <span aria-hidden="true">·</span>
                          <span>{ERROR_CATEGORY_LABELS[rec.errorCategory]}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onStartReview(rec.id)}
                        className="px-3 py-1.5 rounded-lg border border-[#E7E5D8] bg-[#F1F4EA] text-xs font-medium text-[#173D24] hover:bg-[#E9EDDF] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Ôn ngay
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Recently Added */}
            <section className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-6 flex flex-col">
              <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#E7E5D8]">
                <h2 className="font-display text-lg font-semibold text-[#173D24]">
                  Mới thêm gần đây
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('notebook')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#245A2E] hover:text-[#173D24] whitespace-nowrap cursor-pointer"
                >
                  <span>Xem toàn bộ sổ tay</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              <ul className="divide-y divide-[#E7E5D8]">
                {recentList.map((rec) => (
                  <li key={rec.id} className="py-3.5 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenRecord(rec.id)}
                        className="text-left text-sm font-medium text-[#23352A] hover:text-[#245A2E] line-clamp-1 cursor-pointer"
                      >
                        <MathText text={rec.title} />
                      </button>
                      <div className="mt-1 text-xs text-[#718071] flex flex-wrap items-center gap-x-2">
                        <span>{rec.subject}</span>
                        <span aria-hidden="true">·</span>
                        <span>{rec.topic || 'Chưa phân chủ đề'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {new Date(rec.createdAt).toLocaleDateString('vi-VN')}
                        </span>
                      </div>
                    </div>
                    <StatusIndicator status={evaluateRecordStatus(rec)} />
                  </li>
                ))}
              </ul>
            </section>
          </div>

          {/* Subject Overview & Quick Link to Thinking Lab */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <section className="lg:col-span-2 bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-6">
              <h2 className="font-display text-lg font-semibold text-[#173D24] pb-4 border-b border-[#E7E5D8]">
                Tổng quan theo môn học
              </h2>
              <div className="divide-y divide-[#E7E5D8]">
                {metrics.bySubject.map((item) => (
                  <div
                    key={item.subject}
                    className="py-3 flex items-center justify-between gap-4 text-sm"
                  >
                    <span className="font-medium text-[#23352A]">{item.subject}</span>
                    <div className="flex items-center gap-4 text-xs text-[#718071] tabular-nums">
                      <span>{item.total} lỗi sai</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#47764B] font-medium">
                        {item.mastered} đã làm chủ
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="bg-[#F1F4EA] border border-[#E7E5D8] rounded-xl p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-[#245A2E] font-medium text-sm">
                  <Compass className="w-4 h-4" aria-hidden="true" />
                  <span>Phòng tư duy</span>
                </div>
                <h2 className="font-display text-lg font-semibold text-[#173D24] mt-2">
                  Nhận diện dạng bài & So sánh cách giải nhanh
                </h2>
                <p className="text-sm text-[#718071] mt-2 leading-relaxed">
                  Luyện chọn chiến lược trước khi đặt bút tính và tổng hợp phương pháp dùng chung cho nhiều bài tập.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('thinking-lab')}
                className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-[#245A2E] hover:text-[#173D24] cursor-pointer"
              >
                <span>Mở Phòng tư duy</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </section>
          </div>
        </>
      )}
    </div>
  );
};
