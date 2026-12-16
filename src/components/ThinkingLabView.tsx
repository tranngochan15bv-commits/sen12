import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Bookmark, Compass, Link2, Plus, Trash2, X } from 'lucide-react';
import type { ErrorRecord, MethodLibraryItem, SubjectConfig } from '../types/sen';
import { detectCrossRecordInsights } from '../utils/notebookLogic';
import { MathText } from './MathText';

interface ThinkingLabViewProps {
  records: ErrorRecord[];
  methods: MethodLibraryItem[];
  subjects: SubjectConfig[];
  dismissedInsights: string[];
  onDismissInsight: (id: string) => void;
  onOpenRecord: (id: string) => void;
  onAddMethod: (method: MethodLibraryItem) => void;
  onDeleteMethod?: (id: string) => Promise<void>;
  onLinkMethodToError: (methodId: string, errorId: string) => void;
}

type LabTab = 'patterns' | 'library' | 'traps' | 'transfer';

export const ThinkingLabView: React.FC<ThinkingLabViewProps> = ({
  records,
  methods,
  subjects,
  dismissedInsights,
  onDismissInsight,
  onOpenRecord,
  onAddMethod,
  onDeleteMethod,
  onLinkMethodToError,
}) => {
  const [activeTab, setActiveTab] = useState<LabTab>('patterns');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [showAddMethod, setShowAddMethod] = useState(false);
  const [confirmDeleteMethodId, setConfirmDeleteMethodId] = useState<string | null>(null);
  const [deletingMethod, setDeletingMethod] = useState(false);

  // Add method form
  const [mTitle, setMTitle] = useState('');
  const [mSubject, setMSubject] = useState(subjects[0]?.name || 'Toán học');
  const [mTopic, setMTopic] = useState('');
  const [mSignals, setMSignals] = useState('');
  const [mCoreIdea, setMCoreIdea] = useState('');
  const [mConditions, setMConditions] = useState('');
  const [mTraps, setMTraps] = useState('');
  const [mSteps, setMSteps] = useState('');

  const activeRecords = useMemo(() => records.filter((r) => !r.archived), [records]);

  const insights = useMemo(
    () =>
      detectCrossRecordInsights(activeRecords).filter(
        (ins) => !dismissedInsights.includes(ins.id)
      ),
    [activeRecords, dismissedInsights]
  );

  const filteredMethods = useMemo(
    () =>
      methods.filter((m) => subjectFilter === 'all' || m.subject === subjectFilter),
    [methods, subjectFilter]
  );

  const aggregatedTraps = useMemo(() => {
    const items: Array<{ recordId: string; recordTitle: string; subject: string; trap: string; method: string }> = [];
    for (const r of activeRecords) {
      if (subjectFilter !== 'all' && r.subject !== subjectFilter) continue;
      for (const m of r.analysis?.methods || []) {
        for (const trap of m.commonTraps) {
          items.push({
            recordId: r.id,
            recordTitle: r.title,
            subject: r.subject,
            trap,
            method: m.name,
          });
        }
      }
    }
    return items;
  }, [activeRecords, subjectFilter]);

  const transferPool = useMemo(() => {
    const list: Array<{
      recordId: string;
      subject: string;
      topic: string;
      difficulty: string;
      prompt: string;
    }> = [];
    for (const r of activeRecords) {
      if (subjectFilter !== 'all' && r.subject !== subjectFilter) continue;
      for (const ex of r.analysis?.similarExercises || []) {
        if (
          ex.difficulty === 'near_transfer' ||
          ex.difficulty === 'variation' ||
          ex.difficulty === 'mixed_application' ||
          ex.difficulty === 'challenge'
        ) {
          list.push({
            recordId: r.id,
            subject: r.subject,
            topic: r.topic,
            difficulty: ex.difficulty,
            prompt: ex.prompt,
          });
        }
      }
    }
    return list;
  }, [activeRecords, subjectFilter]);

  const handleCreateMethod = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mTitle.trim() || !mCoreIdea.trim()) return;
    const nowIso = new Date().toISOString();
    onAddMethod({
      id: `meth-${Date.now()}`,
      title: mTitle.trim(),
      subject: mSubject,
      topic: mTopic.trim() || 'Tổng quát',
      recognitionSignals: mSignals.split('\n').map((s) => s.trim()).filter(Boolean),
      coreIdea: mCoreIdea.trim(),
      conditions: mConditions.split('\n').map((s) => s.trim()).filter(Boolean),
      limitations: [],
      commonTraps: mTraps.split('\n').map((s) => s.trim()).filter(Boolean),
      steps: mSteps.split('\n').map((s) => s.trim()).filter(Boolean),
      linkedErrorIds: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    setMTitle('');
    setMTopic('');
    setMSignals('');
    setMCoreIdea('');
    setMConditions('');
    setMTraps('');
    setMSteps('');
    setShowAddMethod(false);
    setActiveTab('library');
  };

  const handleConfirmDeleteMethod = async () => {
    if (!confirmDeleteMethodId || !onDeleteMethod) return;
    setDeletingMethod(true);
    try {
      await onDeleteMethod(confirmDeleteMethodId);
      setConfirmDeleteMethodId(null);
    } finally {
      setDeletingMethod(false);
    }
  };

  return (
    <div className="space-y-6 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E7E5D8]">
        <div className="min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#173D24]">
            Phòng tư duy
          </h1>
          <p className="text-sm text-[#718071] mt-1">
            Nhận diện dấu hiệu bài toán, rèn lộ trình chọn chiến lược và lưu trữ phương pháp giải nhanh hợp lệ.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
          <select
            aria-label="Lọc theo môn học trong Phòng tư duy"
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="min-w-0 max-w-full px-3 py-2 text-sm bg-[#FAFAEF] border border-[#E7E5D8] rounded-lg"
          >
            <option value="all">Tất cả môn học</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowAddMethod(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-sm font-semibold hover:bg-[#173D24] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Thêm phương pháp</span>
          </button>
        </div>
      </div>

      {/* Cross-Record Insights */}
      {insights.length > 0 && (
        <section aria-label="Gợi ý liên kết giữa các lỗi sai" className="space-y-3">
          <h2 className="text-sm font-semibold text-[#173D24]">
            Phát hiện mẫu lỗi lặp lại trong sổ tay của bạn
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {insights.map((ins) => (
              <div
                key={ins.id}
                className="p-4 rounded-xl bg-[#F1F4EA] border border-[#E7E5D8] flex flex-col justify-between gap-3 min-w-0"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#173D24]">
                      <MathText text={ins.title} />
                    </div>
                    <p className="text-xs text-[#23352A]/85 mt-1 leading-relaxed">
                      <MathText text={ins.description} />
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDismissInsight(ins.id)}
                    aria-label={`Ẩn gợi ý ${ins.title}`}
                    className="p-1 text-[#718071] hover:text-[#23352A] cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {ins.recordIds.slice(0, 3).map((rid) => {
                    const rec = activeRecords.find((r) => r.id === rid);
                    if (!rec) return null;
                    return (
                      <button
                        key={rid}
                        type="button"
                        onClick={() => onOpenRecord(rid)}
                        className="text-xs font-medium text-[#245A2E] hover:underline cursor-pointer text-left"
                      >
                        Mở: <MathText text={rec.title.slice(0, 34)} />...
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Lab Sub-Navigation */}
      <div className="flex flex-wrap gap-1 p-1 bg-[#E9EDDF] rounded-lg max-w-full sm:w-fit">
        {(
          [
            { id: 'patterns', label: 'Nhận diện & Lộ trình' },
            { id: 'library', label: `Thư viện phương pháp (${filteredMethods.length})` },
            { id: 'traps', label: 'Phát hiện bẫy' },
            { id: 'transfer', label: 'Luyện chuyển đổi' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-3 py-2 rounded-md text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer ${
              activeTab === t.id
                ? 'bg-[#FAFAEF] text-[#173D24] shadow-xs'
                : 'text-[#718071] hover:text-[#23352A]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: PATTERNS & THINKING PATH */}
      {activeTab === 'patterns' && (
        <div className="space-y-4">
          {activeRecords.filter((r) => r.analysis && (subjectFilter === 'all' || r.subject === subjectFilter)).length === 0 ? (
            <div className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-8 text-center text-sm text-[#718071]">
              Chưa có bản ghi nào đã phân tích Gemini AI cho bộ lọc này. Hãy phân tích một lỗi sai để xem lộ trình tư duy tại đây.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {activeRecords
                .filter(
                  (r) =>
                    r.analysis &&
                    (subjectFilter === 'all' || r.subject === subjectFilter)
                )
                .map((r) => (
                  <article
                    key={r.id}
                    className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-5 sm:p-6 space-y-4 min-w-0"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs text-[#3F7334] font-medium">
                          {r.subject} · {r.topic}
                        </div>
                        <h3 className="font-display text-lg font-semibold text-[#173D24] mt-0.5 break-words">
                          <MathText text={r.title} />
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenRecord(r.id)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#245A2E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>Xem chi tiết</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="p-3.5 rounded-lg bg-[#F1F4EA]/70 text-xs space-y-1.5">
                      <div className="font-semibold text-[#173D24]">Lý do chọn chiến lược:</div>
                      <p className="text-[#23352A] leading-relaxed">
                        <MathText text={r.analysis!.thinkingPath.strategySelectionReason} />
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-[#718071]">
                        Các bước ra quyết định:
                      </div>
                      <ol className="list-decimal pl-5 text-xs space-y-1 text-[#23352A]">
                        {r.analysis!.thinkingPath.decisionSteps.map((st, idx) => (
                          <li key={idx}>
                            <MathText text={st} />
                          </li>
                        ))}
                      </ol>
                    </div>
                  </article>
                ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: METHOD LIBRARY */}
      {activeTab === 'library' && (
        <div className="space-y-4">
          {filteredMethods.length === 0 ? (
            <div className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-8 text-center text-sm text-[#718071]">
              Chưa có phương pháp nào trong thư viện cho môn học này.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredMethods.map((m) => (
                <article
                  key={m.id}
                  className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-5 sm:p-6 space-y-4 min-w-0"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 min-w-0">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-xs text-[#3F7334] font-medium">
                        <Bookmark className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {m.subject} · {m.topic}
                        </span>
                      </div>
                      <h3 className="font-display text-xl font-semibold text-[#173D24] mt-1 break-words">
                        <MathText text={m.title} />
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 max-w-full">
                      {activeRecords.length > 0 && (
                        <div className="flex items-center gap-2 max-w-full min-w-0">
                          <Link2 className="w-3.5 h-3.5 text-[#718071] shrink-0" aria-hidden="true" />
                          <select
                            aria-label={`Liên kết phương pháp ${m.title} với một lỗi sai`}
                            defaultValue=""
                            onChange={(e) => {
                              if (e.target.value) {
                                onLinkMethodToError(m.id, e.target.value);
                                e.target.value = '';
                              }
                            }}
                            className="max-w-full min-w-0 px-2.5 py-1.5 text-xs bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
                          >
                            <option value="">+ Liên kết thêm bài lỗi...</option>
                            {activeRecords
                              .filter((r) => !m.linkedErrorIds.includes(r.id))
                              .map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.title}
                                </option>
                              ))}
                          </select>
                        </div>
                      )}

                      {onDeleteMethod && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteMethodId(m.id)}
                          aria-label={`Xóa phương pháp ${m.title}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E7E5D8] text-xs font-medium text-[#718071] hover:text-[#B84B43] hover:border-[#B84B43]/30 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Xóa</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-sm leading-relaxed">
                    <strong>Ý tưởng cốt lõi: </strong>
                    <MathText text={m.coreIdea} />
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    <div className="p-4 rounded-lg bg-[#F7F6ED] border border-[#E7E5D8] space-y-1.5">
                      <div className="font-semibold text-[#173D24]">Dấu hiệu nhận diện</div>
                      <ul className="list-disc pl-4 space-y-1">
                        {m.recognitionSignals.map((sig, i) => (
                          <li key={i}>
                            <MathText text={sig} />
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="p-4 rounded-lg bg-[#F7F6ED] border border-[#E7E5D8] space-y-1.5">
                      <div className="font-semibold text-[#173D24]">Điều kiện & Bẫy cần tránh</div>
                      <ul className="list-disc pl-4 space-y-1">
                        {m.conditions.map((c, i) => (
                          <li key={`c-${i}`}>
                            <MathText text={c} />
                          </li>
                        ))}
                        {m.commonTraps.map((t, i) => (
                          <li key={`t-${i}`} className="text-[#B84B43]">
                            <MathText text={t} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {m.linkedErrorIds.length > 0 && (
                    <div className="pt-3 border-t border-[#E7E5D8] flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-[#718071]">Bài lỗi liên quan:</span>
                      {m.linkedErrorIds.map((eid) => {
                        const rec = records.find((r) => r.id === eid);
                        if (!rec) return null;
                        return (
                          <button
                            key={eid}
                            type="button"
                            onClick={() => onOpenRecord(eid)}
                            className="text-[#245A2E] font-medium hover:underline cursor-pointer text-left"
                          >
                            <MathText text={rec.title} />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: TRAP DETECTOR */}
      {activeTab === 'traps' && (
        <div className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 text-[#B98532] font-semibold text-sm">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Các bẫy biến đổi & mẹo sai thường gặp</span>
          </div>

          {aggregatedTraps.length === 0 ? (
            <p className="text-sm text-[#718071]">Chưa ghi nhận bẫy nào ở bộ lọc hiện tại.</p>
          ) : (
            <ul className="divide-y divide-[#E7E5D8]">
              {aggregatedTraps.map((item, idx) => (
                <li key={idx} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#23352A]">
                      <MathText text={item.trap} />
                    </div>
                    <div className="text-xs text-[#718071] mt-0.5">
                      {item.subject} · Phương pháp: <MathText text={item.method} />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenRecord(item.recordId)}
                    className="text-xs font-semibold text-[#245A2E] hover:underline whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
                  >
                    Xem bài: <MathText text={item.recordTitle.slice(0, 28)} />...
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* TAB 4: TRANSFER PRACTICE */}
      {activeTab === 'transfer' && (
        <div className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 text-[#245A2E] font-semibold text-sm">
            <Compass className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Bài tập vận dụng đổi bối cảnh (Transfer Practice)</span>
          </div>
          {transferPool.length === 0 ? (
            <p className="text-sm text-[#718071]">
              Hãy phân tích các bản ghi lỗi sai bằng Gemini AI để tạo bộ câu hỏi vận dụng đa dạng.
            </p>
          ) : (
            <ul className="divide-y divide-[#E7E5D8]">
              {transferPool.map((item, idx) => (
                <li key={idx} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="text-xs text-[#718071]">
                      {item.subject} · {item.topic}
                    </div>
                    <div className="text-sm font-medium text-[#173D24]">
                      <MathText text={item.prompt} />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenRecord(item.recordId)}
                    className="px-3.5 py-2 rounded-lg bg-[#F1F4EA] border border-[#E7E5D8] text-xs font-semibold text-[#173D24] hover:bg-[#E9EDDF] whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
                  >
                    Làm bài & Chấm điểm
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Modal Add Method */}
      {showAddMethod && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-method-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#102B1B]/45 p-4"
        >
          <form
            onSubmit={handleCreateMethod}
            className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-xl"
          >
            <h2 id="add-method-title" className="font-display text-lg font-semibold text-[#173D24]">
              Thêm phương pháp vào thư viện
            </h2>
            <div>
              <label htmlFor="m-title" className="block text-xs font-medium mb-1">
                Tên phương pháp *
              </label>
              <input
                id="m-title"
                required
                value={mTitle}
                onChange={(e) => setMTitle(e.target.value)}
                placeholder="Ví dụ: Đặt ẩn phụ đưa về bậc hai"
                className="w-full px-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="m-subject" className="block text-xs font-medium mb-1">
                  Môn học
                </label>
                <select
                  id="m-subject"
                  value={mSubject}
                  onChange={(e) => setMSubject(e.target.value)}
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
                <label htmlFor="m-topic" className="block text-xs font-medium mb-1">
                  Chủ đề
                </label>
                <input
                  id="m-topic"
                  value={mTopic}
                  onChange={(e) => setMTopic(e.target.value)}
                  placeholder="Bất phương trình..."
                  className="w-full px-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
                />
              </div>
            </div>
            <div>
              <label htmlFor="m-idea" className="block text-xs font-medium mb-1">
                Ý tưởng cốt lõi *
              </label>
              <textarea
                id="m-idea"
                required
                rows={2}
                value={mCoreIdea}
                onChange={(e) => setMCoreIdea(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="m-signals" className="block text-xs font-medium mb-1">
                Dấu hiệu nhận diện (mỗi dòng 1 ý)
              </label>
              <textarea
                id="m-signals"
                rows={2}
                value={mSignals}
                onChange={(e) => setMSignals(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="m-conditions" className="block text-xs font-medium mb-1">
                Điều kiện áp dụng (mỗi dòng 1 ý)
              </label>
              <textarea
                id="m-conditions"
                rows={2}
                value={mConditions}
                onChange={(e) => setMConditions(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="m-traps" className="block text-xs font-medium mb-1">
                Bẫy thường gặp (mỗi dòng 1 ý)
              </label>
              <textarea
                id="m-traps"
                rows={2}
                value={mTraps}
                onChange={(e) => setMTraps(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="m-steps" className="block text-xs font-medium mb-1">
                Các bước thực hiện (mỗi dòng 1 bước)
              </label>
              <textarea
                id="m-steps"
                rows={2}
                value={mSteps}
                onChange={(e) => setMSteps(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddMethod(false)}
                className="px-4 py-2 text-sm text-[#718071] cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-sm font-semibold cursor-pointer"
              >
                Lưu phương pháp
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Method Dialog */}
      {confirmDeleteMethodId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-method-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#102B1B]/45 p-4"
        >
          <div className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h2 id="delete-method-title" className="font-display text-lg font-semibold text-[#173D24]">
              Xác nhận xóa phương pháp
            </h2>
            <p className="text-sm text-[#718071] leading-relaxed">
              Bạn có chắc muốn xóa phương pháp này khỏi Thư viện phương pháp của mình không? Các bản ghi lỗi sai liên quan vẫn được giữ nguyên.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingMethod}
                onClick={() => setConfirmDeleteMethodId(null)}
                className="px-4 py-2 text-sm font-medium text-[#23352A] border border-[#E7E5D8] rounded-lg hover:bg-[#F1F4EA] cursor-pointer"
              >
                Giữ lại
              </button>
              <button
                type="button"
                disabled={deletingMethod}
                onClick={() => void handleConfirmDeleteMethod()}
                className="px-4 py-2 rounded-lg bg-[#B84B43] text-white text-sm font-semibold hover:bg-[#9c3b34] cursor-pointer disabled:opacity-60"
              >
                {deletingMethod ? 'Đang xóa...' : 'Xác nhận xóa'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
