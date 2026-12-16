import React, { useMemo, useState } from 'react';
import { Archive, ArchiveRestore, Edit3, Plus, Search, Trash2 } from 'lucide-react';
import type { ErrorCategory, ErrorRecord, ErrorStatus, SubjectConfig } from '../types/sen';
import { evaluateRecordStatus } from '../utils/fsrs';
import {
  ERROR_CATEGORY_LABELS,
  ERROR_STATUS_LABELS,
  filterAndSortRecords,
  type NotebookFilters,
} from '../utils/notebookLogic';
import { StatusIndicator } from './StatusIndicator';
import { MathText } from './MathText';

interface NotebookViewProps {
  records: ErrorRecord[];
  subjects: SubjectConfig[];
  initialSearchQuery?: string;
  initialSubjectFilter?: string;
  onOpenRecord: (id: string) => void;
  onAddNew: () => void;
  onUpdateRecordMeta: (
    id: string,
    patch: Partial<Pick<ErrorRecord, 'title' | 'subject' | 'topic' | 'errorCategory' | 'tags'>>
  ) => void;
  onToggleArchive: (id: string) => void;
  onDeleteRecord: (id: string) => void;
}

export const NotebookView: React.FC<NotebookViewProps> = ({
  records,
  subjects,
  initialSearchQuery = '',
  initialSubjectFilter = 'all',
  onOpenRecord,
  onAddNew,
  onUpdateRecordMeta,
  onToggleArchive,
  onDeleteRecord,
}) => {
  const [filters, setFilters] = useState<NotebookFilters>({
    query: initialSearchQuery,
    subject: initialSubjectFilter,
    topic: 'all',
    category: 'all',
    status: 'all',
    includeArchived: false,
    sortBy: 'newest',
  });

  const [editingRecord, setEditingRecord] = useState<ErrorRecord | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSubject, setEditSubject] = useState('');
  const [editTopic, setEditTopic] = useState('');
  const [editCategory, setEditCategory] = useState<ErrorCategory>('conceptual');
  const [editTags, setEditTags] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const availableTopics = useMemo(() => {
    const set = new Set<string>();
    for (const r of records) {
      if (filters.subject === 'all' || r.subject === filters.subject) {
        if (r.topic) set.add(r.topic);
      }
    }
    return Array.from(set).sort();
  }, [records, filters.subject]);

  const filteredRecords = useMemo(() => filterAndSortRecords(records, filters), [records, filters]);

  const startEdit = (rec: ErrorRecord) => {
    setEditingRecord(rec);
    setEditTitle(rec.title);
    setEditSubject(rec.subject);
    setEditTopic(rec.topic);
    setEditCategory(rec.errorCategory);
    setEditTags(rec.tags.join(', '));
  };

  const submitEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord || !editTitle.trim()) return;
    onUpdateRecordMeta(editingRecord.id, {
      title: editTitle.trim(),
      subject: editSubject,
      topic: editTopic.trim(),
      errorCategory: editCategory,
      tags: editTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
    });
    setEditingRecord(null);
  };

  return (
    <div className="space-y-6 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E7E5D8]">
        <div className="min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#173D24]">
            Sổ tay lỗi sai
          </h1>
          <p className="text-sm text-[#718071] mt-1">
            Tìm kiếm, lọc theo môn học, nguyên nhân gốc rễ và lịch ôn tập.
          </p>
        </div>
        <button
          type="button"
          onClick={onAddNew}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-sm font-semibold hover:bg-[#173D24] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Thêm lỗi sai</span>
        </button>
      </div>

      {/* Filter & Search Bar */}
      <section
        aria-label="Bộ lọc sổ tay"
        className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-4 sm:p-5 space-y-4 min-w-0"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative min-w-0">
            <label htmlFor="notebook-search" className="sr-only">
              Tìm theo tiêu đề, công thức, chủ đề hoặc nguyên nhân
            </label>
            <Search
              className="w-4 h-4 text-[#718071] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="notebook-search"
              type="search"
              value={filters.query}
              onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))}
              placeholder="Tìm tiêu đề, công thức, từ khóa, nguyên nhân..."
              className="w-full min-w-0 pl-9 pr-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg focus:outline-none focus:border-[#245A2E]"
            />
          </div>

          <div className="md:col-span-2 min-w-0">
            <label htmlFor="filter-subject" className="sr-only">
              Lọc theo môn học
            </label>
            <select
              id="filter-subject"
              value={filters.subject}
              onChange={(e) =>
                setFilters((f) => ({ ...f, subject: e.target.value, topic: 'all' }))
              }
              className="w-full min-w-0 px-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg focus:outline-none focus:border-[#245A2E]"
            >
              <option value="all">Tất cả môn học</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2 min-w-0">
            <label htmlFor="filter-topic" className="sr-only">
              Lọc theo chủ đề
            </label>
            <select
              id="filter-topic"
              value={filters.topic}
              onChange={(e) => setFilters((f) => ({ ...f, topic: e.target.value }))}
              className="w-full min-w-0 px-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg focus:outline-none focus:border-[#245A2E]"
            >
              <option value="all">Tất cả chủ đề</option>
              {availableTopics.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3 min-w-0">
            <label htmlFor="sort-records" className="sr-only">
              Sắp xếp
            </label>
            <select
              id="sort-records"
              value={filters.sortBy}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  sortBy: e.target.value as NotebookFilters['sortBy'],
                }))
              }
              className="w-full min-w-0 px-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg focus:outline-none focus:border-[#245A2E]"
            >
              <option value="newest">Sắp xếp: Mới nhất</option>
              <option value="oldest">Sắp xếp: Cũ nhất</option>
              <option value="next_review">Sắp xếp: Lịch ôn gần nhất</option>
              <option value="most_repeated">Sắp xếp: Lặp lại nhiều nhất</option>
            </select>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3 pt-2 border-t border-[#E7E5D8] min-w-0">
          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            <select
              aria-label="Lọc theo nhóm lỗi"
              value={filters.category}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  category: e.target.value as ErrorCategory | 'all',
                }))
              }
              className="max-w-full min-w-0 px-3 py-1.5 text-xs bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg focus:outline-none focus:border-[#245A2E]"
            >
              <option value="all">Mọi nhóm nguyên nhân</option>
              {(Object.keys(ERROR_CATEGORY_LABELS) as ErrorCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {ERROR_CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F1F4EA] rounded-lg max-w-full">
              {(['all', 'new', 'learning', 'due', 'mastered'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFilters((f) => ({ ...f, status: st }))}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    filters.status === st
                      ? 'bg-[#FAFAEF] text-[#173D24] shadow-xs'
                      : 'text-[#718071] hover:text-[#23352A]'
                  }`}
                >
                  {st === 'all' ? 'Tất cả' : ERROR_STATUS_LABELS[st as ErrorStatus]}
                </button>
              ))}
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[#718071] cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(filters.includeArchived)}
              onChange={(e) =>
                setFilters((f) => ({ ...f, includeArchived: e.target.checked }))
              }
              className="rounded border-[#E7E5D8] text-[#245A2E]"
            />
            <span>Hiện cả bản ghi đã lưu trữ</span>
          </label>
        </div>
      </section>

      {/* Records List */}
      {filteredRecords.length === 0 ? (
        <div className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-10 text-center">
          <p className="text-sm text-[#718071]">
            Không tìm thấy lỗi sai nào khớp với bộ lọc hiện tại.
          </p>
          <button
            type="button"
            onClick={() =>
              setFilters({
                query: '',
                subject: 'all',
                topic: 'all',
                category: 'all',
                status: 'all',
                includeArchived: false,
                sortBy: 'newest',
              })
            }
            className="mt-4 px-4 py-2 text-sm font-medium text-[#245A2E] border border-[#E7E5D8] rounded-lg hover:bg-[#F1F4EA] cursor-pointer"
          >
            Đặt lại bộ lọc
          </button>
        </div>
      ) : (
        <div className="space-y-3" data-testid="notebook-record-list">
          {filteredRecords.map((rec) => {
            const effectiveStatus = evaluateRecordStatus(rec);
            return (
              <article
                key={rec.id}
                className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-4 sm:p-5 hover:border-[#3F7334]/50 transition-colors min-w-0"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 min-w-0">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#718071] mb-1.5">
                      <span className="font-medium text-[#3F7334]">{rec.subject}</span>
                      {rec.topic && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{rec.topic}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{ERROR_CATEGORY_LABELS[rec.errorCategory]}</span>
                      <span aria-hidden="true">·</span>
                      <StatusIndicator status={effectiveStatus} />
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenRecord(rec.id)}
                      className="text-left font-display text-lg font-semibold text-[#173D24] hover:text-[#245A2E] cursor-pointer block max-w-full break-words"
                    >
                      <MathText text={rec.title} />
                    </button>

                    {rec.promptText && (
                      <div className="mt-2 text-sm text-[#23352A]/85 line-clamp-2 break-words">
                        <MathText text={rec.promptText} />
                      </div>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#718071] tabular-nums">
                      <span>
                        Ôn tiếp theo:{' '}
                        <strong className="font-medium text-[#23352A]">
                          {new Date(rec.reviewCard.dueAt).toLocaleDateString('vi-VN')}
                        </strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Lặp lại: {rec.reoccurrenceCount} lần</span>
                      {rec.analysis && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Đã phân tích bằng Gemini AI</span>
                        </>
                      )}
                      {rec.archived && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#B98532] font-medium">Đã lưu trữ</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-start gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenRecord(rec.id)}
                      className="px-3.5 py-2 rounded-lg bg-[#F1F4EA] border border-[#E7E5D8] text-xs font-semibold text-[#173D24] hover:bg-[#E9EDDF] whitespace-nowrap cursor-pointer"
                    >
                      Mở bài học
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => startEdit(rec)}
                        aria-label={`Sửa thông tin "${rec.title}"`}
                        className="p-2 rounded-lg text-[#718071] hover:text-[#23352A] hover:bg-[#F1F4EA] cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleArchive(rec.id)}
                        aria-label={
                          rec.archived ? `Khôi phục "${rec.title}"` : `Lưu trữ "${rec.title}"`
                        }
                        className="p-2 rounded-lg text-[#718071] hover:text-[#23352A] hover:bg-[#F1F4EA] cursor-pointer"
                      >
                        {rec.archived ? (
                          <ArchiveRestore className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Archive className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(rec.id)}
                        aria-label={`Xóa "${rec.title}"`}
                        className="p-2 rounded-lg text-[#718071] hover:text-[#B84B43] hover:bg-[#B84B43]/10 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Edit Metadata Dialog */}
      {editingRecord && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-meta-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#102B1B]/45 p-4"
        >
          <form
            onSubmit={submitEdit}
            className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl"
          >
            <h2 id="edit-meta-title" className="font-display text-lg font-semibold text-[#173D24]">
              Cập nhật thông tin thẻ lỗi sai
            </h2>

            <div>
              <label htmlFor="edit-title" className="block text-xs font-medium text-[#23352A] mb-1">
                Tiêu đề
              </label>
              <input
                id="edit-title"
                type="text"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg focus:outline-none focus:border-[#245A2E]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="edit-subject" className="block text-xs font-medium text-[#23352A] mb-1">
                  Môn học
                </label>
                <select
                  id="edit-subject"
                  value={editSubject}
                  onChange={(e) => setEditSubject(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="edit-topic" className="block text-xs font-medium text-[#23352A] mb-1">
                  Chủ đề
                </label>
                <input
                  id="edit-topic"
                  type="text"
                  value={editTopic}
                  onChange={(e) => setEditTopic(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
                />
              </div>
            </div>

            <div>
              <label htmlFor="edit-cat" className="block text-xs font-medium text-[#23352A] mb-1">
                Nhóm nguyên nhân
              </label>
              <select
                id="edit-cat"
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value as ErrorCategory)}
                className="w-full px-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
              >
                {(Object.keys(ERROR_CATEGORY_LABELS) as ErrorCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {ERROR_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="edit-tags" className="block text-xs font-medium text-[#23352A] mb-1">
                Thẻ ghi nhớ (cách nhau bằng dấu phẩy)
              </label>
              <input
                id="edit-tags"
                type="text"
                value={editTags}
                onChange={(e) => setEditTags(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="px-4 py-2 text-sm font-medium text-[#718071] hover:text-[#23352A] cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-sm font-semibold hover:bg-[#173D24] cursor-pointer"
              >
                Lưu thay đổi
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Dialog */}
      {confirmDeleteId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#102B1B]/45 p-4"
        >
          <div className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h2 id="delete-confirm-title" className="font-display text-lg font-semibold text-[#173D24]">
              Xác nhận xóa bản ghi lỗi sai
            </h2>
            <p className="text-sm text-[#718071] leading-relaxed">
              Thao tác này sẽ xóa vĩnh viễn đề bài, phân tích Gemini AI và toàn bộ lịch sử ôn tập của bản ghi này và không thể khôi phục. Nếu muốn tạm ẩn, bạn có thể chọn Lưu trữ.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-4 py-2 text-sm font-medium text-[#23352A] border border-[#E7E5D8] rounded-lg hover:bg-[#F1F4EA] cursor-pointer"
              >
                Giữ lại
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteRecord(confirmDeleteId);
                  setConfirmDeleteId(null);
                }}
                className="px-4 py-2 rounded-lg bg-[#B84B43] text-white text-sm font-semibold hover:bg-[#9c3b34] cursor-pointer"
              >
                Xóa vĩnh viễn
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
