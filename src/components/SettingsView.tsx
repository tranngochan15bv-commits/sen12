import React, { useState } from 'react';
import {
  Bell,
  Download,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import type {
  AiUsageSummary,
  AuthUser,
  ErrorRecord,
  ExplanationDepth,
  GeminiModelId,
  MethodLibraryItem,
  ThinkingLevel,
  UserSettings,
} from '../types/sen';
import { validateBackupPayload } from '../utils/notebookLogic';

interface SettingsViewProps {
  user: AuthUser;
  settings: UserSettings;
  records: ErrorRecord[];
  methods: MethodLibraryItem[];
  aiUsage: AiUsageSummary | null;
  onRefreshUsage: () => void;
  onUpdateSettings: (next: UserSettings) => void;
  onUpdateProfile: (fullName: string, nextSettings: UserSettings) => Promise<void>;
  onLogout: () => void;
  onImportBackup: (data: {
    records: ErrorRecord[];
    methods: MethodLibraryItem[];
    settings: UserSettings;
  }) => void;
  onRestoreDemo: () => void;
  onClearAll: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  settings,
  records,
  methods,
  aiUsage,
  onRefreshUsage,
  onUpdateSettings,
  onUpdateProfile,
  onLogout,
  onImportBackup,
  onRestoreDemo,
  onClearAll,
}) => {
  const [profileFullName, setProfileFullName] = useState(user.fullName);
  const [savingProfile, setSavingProfile] = useState(false);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState(settings.subjects[0]?.id || '');
  const [newTopicName, setNewTopicName] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = profileFullName.trim();
    if (trimmed.length < 2) {
      setStatusMessage('Họ tên phải có ít nhất 2 ký tự.');
      return;
    }
    setSavingProfile(true);
    try {
      await onUpdateProfile(trimmed, {
        ...settings,
        displayName: settings.displayName.trim() || trimmed,
      });
      setStatusMessage('Đã cập nhật thông tin hồ sơ tài khoản.');
    } catch (err) {
      setStatusMessage((err as Error).message || 'Không thể lưu hồ sơ.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddSubject = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newSubjectName.trim();
    if (!trimmed) return;
    if (settings.subjects.some((s) => s.name.toLowerCase() === trimmed.toLowerCase())) {
      setStatusMessage('Môn học này đã tồn tại.');
      return;
    }
    const newSubj = {
      id: `subj-${Date.now()}`,
      name: trimmed,
      topics: [],
    };
    onUpdateSettings({
      ...settings,
      subjects: [...settings.subjects, newSubj],
    });
    setSelectedSubjectId(newSubj.id);
    setNewSubjectName('');
    setStatusMessage(`Đã thêm môn học "${trimmed}".`);
  };

  const handleAddTopic = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTopicName.trim();
    if (!trimmed || !selectedSubjectId) return;
    onUpdateSettings({
      ...settings,
      subjects: settings.subjects.map((s) =>
        s.id === selectedSubjectId && !s.topics.includes(trimmed)
          ? { ...s, topics: [...s.topics, trimmed] }
          : s
      ),
    });
    setNewTopicName('');
    setStatusMessage(`Đã thêm chủ đề "${trimmed}".`);
  };

  const handleRequestNotifications = async () => {
    if (!('Notification' in window)) {
      setStatusMessage('Trình duyệt hiện tại không hỗ trợ thông báo đẩy. Hệ thống vẫn nhắc bạn ngay trong ứng dụng.');
      return;
    }
    const perm = await Notification.requestPermission();
    onUpdateSettings({
      ...settings,
      browserNotifications: perm === 'granted',
    });
    setStatusMessage(
      perm === 'granted'
        ? 'Đã bật thông báo nhắc ôn tập trên trình duyệt.'
        : 'Bạn đã tắt quyền thông báo trình duyệt. Nhắc nhở sẽ hiển thị ngay trên thanh đầu trang.'
    );
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'Smart Error Notebook (SEN)',
      records,
      methods,
      settings,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sen-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMessage('Đã xuất tệp sao lưu JSON thành công.');
  };

  const handleImportJson = (files: FileList | null) => {
    if (!files || !files[0]) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const check = validateBackupPayload(parsed);
        if (!check.valid) {
          setStatusMessage(check.error || 'Tệp sao lưu không hợp lệ.');
          return;
        }
        onImportBackup({
          records: parsed.records,
          methods: parsed.methods,
          settings: parsed.settings,
        });
        setStatusMessage('Đã khôi phục dữ liệu từ tệp sao lưu.');
      } catch {
        setStatusMessage('Không thể đọc tệp JSON này.');
      }
    };
    reader.readAsText(files[0]);
  };

  const preferredModel: GeminiModelId = settings.preferredModel || 'gemini-3.5-flash-lite';

  return (
    <div className="max-w-3xl space-y-6">
      <div className="pb-5 border-b border-[#E7E5D8]">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#173D24]">
          Tài khoản & Cài đặt sổ tay
        </h1>
        <p className="text-sm text-[#718071] mt-1">
          Quản lý hồ sơ tài khoản, theo dõi hạn mức Gemini AI Free Tier và tùy chỉnh môn học cá nhân.
        </p>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="p-3.5 rounded-xl bg-[#F1F4EA] border border-[#E7E5D8] text-sm text-[#173D24]"
        >
          {statusMessage}
        </div>
      )}

      {/* Account Management */}
      <section className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#173D24]">
              Thông tin tài khoản
            </h2>
            <p className="text-xs text-[#718071] mt-0.5">
              Dữ liệu sổ tay được lưu tách biệt và bảo mật theo tài khoản của riêng bạn.
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#B84B43]/30 bg-[#B84B43]/10 text-xs font-semibold text-[#B84B43] hover:bg-[#B84B43]/15 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Đăng xuất</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg p-4">
          <div>
            <div className="text-xs text-[#718071]">Email tài khoản</div>
            <div className="font-medium text-[#173D24] mt-0.5 break-all">{user.email}</div>
          </div>
          <div>
            <div className="text-xs text-[#718071]">Ngày tạo tài khoản</div>
            <div className="font-medium text-[#23352A] mt-0.5 tabular-nums">
              {new Date(user.createdAt).toLocaleDateString('vi-VN')}
            </div>
          </div>
        </div>

        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="set-fullname" className="block text-xs font-medium text-[#23352A] mb-1">
                Họ và tên tài khoản
              </label>
              <input
                id="set-fullname"
                type="text"
                value={profileFullName}
                onChange={(e) => setProfileFullName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="set-name" className="block text-xs font-medium text-[#23352A] mb-1">
                Tên gọi trong sổ tay
              </label>
              <input
                id="set-name"
                type="text"
                value={settings.displayName}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, displayName: e.target.value })
                }
                className="w-full px-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="set-tz" className="block text-xs font-medium text-[#23352A] mb-1">
                Múi giờ nhắc ôn tập
              </label>
              <select
                id="set-tz"
                value={settings.timezone}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, timezone: e.target.value })
                }
                className="w-full px-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
              >
                <option value="Asia/Ho_Chi_Minh">Asia/Ho_Chi_Minh (GMT+7)</option>
                <option value="Asia/Bangkok">Asia/Bangkok (GMT+7)</option>
                <option value="UTC">UTC</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-xs font-semibold hover:bg-[#173D24] disabled:opacity-60 cursor-pointer"
          >
            <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{savingProfile ? 'Đang lưu...' : 'Lưu thông tin tài khoản'}</span>
          </button>
        </form>
      </section>

      {/* Gemini AI Preferences & Usage Tracking */}
      <section className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#173D24]">
              Gia sư Gemini AI & Theo dõi lượt dùng
            </h2>
            <p className="text-xs text-[#718071] mt-0.5">
              Ưu tiên Gemini Free Tier ở máy chủ để phân tích lỗi sai, chấm bài và kiểm tra hiểu bản chất.
            </p>
          </div>
          <button
            type="button"
            onClick={onRefreshUsage}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E7E5D8] bg-[#F1F4EA] text-xs font-medium text-[#173D24] hover:bg-[#E9EDDF] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Cập nhật lượt dùng</span>
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label htmlFor="set-model" className="block text-xs font-medium text-[#23352A] mb-1">
              Mô hình Gemini ưu tiên
            </label>
            <select
              id="set-model"
              value={preferredModel}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  preferredModel: e.target.value as GeminiModelId,
                })
              }
              className="w-full px-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
            >
              <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash-Lite (Free Tier · Nhanh & Ổn định)</option>
              <option value="gemini-4-hydrogen">Gemini 4 Hydrogen (Suy luận sâu · Dự phòng về 3.5 Flash-Lite)</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="set-depth" className="block text-xs font-medium text-[#23352A] mb-1">
                Độ sâu giải thích mặc định
              </label>
              <select
                id="set-depth"
                value={settings.preferredDepth}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    preferredDepth: e.target.value as ExplanationDepth,
                  })
                }
                className="w-full px-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
              >
                <option value="quick">Hiểu nhanh (Súc tích)</option>
                <option value="detailed">Chi tiết (Cân bằng)</option>
                <option value="deep">Chuyên sâu (Từ nguyên lý gốc)</option>
              </select>
            </div>

            <div>
              <label htmlFor="set-thinking" className="block text-xs font-medium text-[#23352A] mb-1">
                Mức độ suy luận của Gemini AI
              </label>
              <select
                id="set-thinking"
                value={settings.thinkingLevel}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    thinkingLevel: e.target.value as ThinkingLevel,
                  })
                }
                className="w-full px-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
              >
                <option value="low">Nhanh (Phản hồi sớm)</option>
                <option value="medium">Cân bằng (Khuyên dùng)</option>
                <option value="high">Kỹ lưỡng (Bài toán phức tạp)</option>
              </select>
            </div>
          </div>
        </div>

        {aiUsage && (
          <div className="pt-4 border-t border-[#E7E5D8] space-y-3">
            <div className="grid grid-cols-3 gap-3">
              <div className="p-3 rounded-lg bg-[#F7F6ED] border border-[#E7E5D8]">
                <div className="text-xs text-[#718071]">Đã dùng hôm nay (24h)</div>
                <div className="font-mono text-base font-semibold text-[#173D24] mt-0.5 tabular-nums">
                  {aiUsage.usedToday} / {aiUsage.dailyLimit}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#F7F6ED] border border-[#E7E5D8]">
                <div className="text-xs text-[#718071]">Lượt còn lại</div>
                <div className="font-mono text-base font-semibold text-[#3F7334] mt-0.5 tabular-nums">
                  {aiUsage.remainingToday}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#F7F6ED] border border-[#E7E5D8]">
                <div className="text-xs text-[#718071]">Giới hạn mỗi phút</div>
                <div className="font-mono text-base font-semibold text-[#23352A] mt-0.5 tabular-nums">
                  {aiUsage.usedLastMinute} / {aiUsage.minuteLimit}
                </div>
              </div>
            </div>

            {aiUsage.recentLogs.length > 0 && (
              <div className="text-xs space-y-1.5">
                <div className="font-semibold text-[#718071]">Nhật ký yêu cầu Gemini AI gần đây:</div>
                <ul className="divide-y divide-[#E7E5D8] bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg px-3">
                  {aiUsage.recentLogs.slice(0, 5).map((log) => (
                    <li key={log.id} className="py-2 flex items-center justify-between gap-2">
                      <span className="font-medium text-[#23352A]">
                        {log.endpoint} · <span className="font-mono">{log.model}</span>
                      </span>
                      <span className="font-mono tabular-nums text-[#718071]">
                        {log.status === 'success' ? 'Thành công' : log.errorCode || log.status} · {log.latencyMs}ms
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Subjects & Custom Topics */}
      <section className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-6 space-y-4">
        <h2 className="font-display text-lg font-semibold text-[#173D24]">
          Môn học & Chủ đề tùy chỉnh
        </h2>

        <form onSubmit={handleAddSubject} className="flex gap-2">
          <input
            type="text"
            value={newSubjectName}
            onChange={(e) => setNewSubjectName(e.target.value)}
            placeholder="Tên môn học mới (ví dụ: Sinh học)..."
            className="flex-1 px-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Thêm môn</span>
          </button>
        </form>

        <form onSubmit={handleAddTopic} className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-[#E7E5D8]">
          <select
            aria-label="Chọn môn học để thêm chủ đề"
            value={selectedSubjectId}
            onChange={(e) => setSelectedSubjectId(e.target.value)}
            className="px-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
          >
            {settings.subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={newTopicName}
            onChange={(e) => setNewTopicName(e.target.value)}
            placeholder="Tên chủ đề mới..."
            className="flex-1 px-3 py-2 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-lg border border-[#E7E5D8] bg-[#F1F4EA] text-xs font-semibold text-[#173D24] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Thêm chủ đề
          </button>
        </form>
      </section>

      {/* Review Reminders */}
      <section className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-6 space-y-4">
        <h2 className="font-display text-lg font-semibold text-[#173D24]">
          Nhắc nhở ôn tập
        </h2>
        <p className="text-xs text-[#718071] leading-relaxed">
          Bật nhắc nhở giúp bạn giữ nhịp ôn tập FSRS đều đặn mỗi ngày. Nếu không cấp quyền trình duyệt, SEN vẫn luôn hiển thị số bài cần ôn ngay trên thanh đầu trang.
        </p>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <label htmlFor="set-reminder-time" className="text-xs font-medium text-[#23352A]">
              Giờ ôn gợi ý:
            </label>
            <input
              id="set-reminder-time"
              type="time"
              value={settings.reminderTime}
              onChange={(e) =>
                onUpdateSettings({ ...settings, reminderTime: e.target.value })
              }
              className="px-3 py-1.5 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg tabular-nums"
            />
          </div>

          <button
            type="button"
            onClick={handleRequestNotifications}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E7E5D8] bg-[#F1F4EA] text-xs font-semibold text-[#173D24] cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {settings.browserNotifications
                ? 'Thông báo trình duyệt: Đang bật'
                : 'Xin quyền thông báo trình duyệt'}
            </span>
          </button>
        </div>
      </section>

      {/* Backup & Data */}
      <section className="bg-[#FAFAEF] border border-[#E7E5D8] rounded-xl p-6 space-y-4">
        <h2 className="font-display text-lg font-semibold text-[#173D24]">
          Sao lưu & Quản lý dữ liệu tài khoản
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Xuất bản sao lưu JSON</span>
          </button>

          <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#E7E5D8] bg-[#F1F4EA] text-xs font-semibold text-[#173D24] cursor-pointer">
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Nhập từ tệp JSON</span>
            <input
              type="file"
              accept="application/json"
              onChange={(e) => handleImportJson(e.target.files)}
              className="sr-only"
            />
          </label>

          <button
            type="button"
            onClick={() => {
              onRestoreDemo();
              setStatusMessage('Đã nạp bộ 3 bài mẫu vào tài khoản của bạn.');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#E7E5D8] bg-[#FAFAEF] text-xs font-medium text-[#23352A] hover:bg-[#F1F4EA] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Nạp dữ liệu mẫu</span>
          </button>
        </div>

        <div className="pt-4 border-t border-[#E7E5D8]">
          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B84B43] hover:underline cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Xóa toàn bộ dữ liệu sổ tay trong tài khoản này</span>
            </button>
          ) : (
            <div className="p-4 rounded-xl bg-[#B84B43]/10 border border-[#B84B43]/30 space-y-3">
              <p className="text-xs text-[#B84B43] font-medium">
                Bạn chắc chắn muốn xóa toàn bộ bản ghi lỗi sai, thư viện phương pháp và lịch sử ôn tập của tài khoản này? Tài khoản đăng nhập vẫn được giữ nguyên.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-3 py-1.5 rounded-lg bg-[#FAFAEF] border border-[#E7E5D8] text-xs font-medium cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                    setStatusMessage('Đã xóa toàn bộ dữ liệu sổ tay trong tài khoản.');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#B84B43] text-white text-xs font-semibold cursor-pointer"
                >
                  Xác nhận xóa hết
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
