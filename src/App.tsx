/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { Bell, Loader2, X } from 'lucide-react';
import type {
  AiUsageSummary,
  AuthUser,
  ErrorRecord,
  MarkingResult,
  MethodLibraryItem,
  NavSection,
  ReviewRating,
  UserSettings,
} from './types/sen';
import { DEFAULT_SETTINGS } from './data/seedData';
import { setUnauthorizedHandler } from './services/apiClient';
import { auth } from './services/firebase';
import {
  clearAllNotebookInFirestore,
  deleteAttachmentFromFirestore,
  deleteMethodInFirestore,
  deleteRecordInFirestore,
  ensureUserProfileDoc,
  importOrSeedNotebookInFirestore,
  loadNotebookForUser,
  saveUserProfileAndSettings,
  seedDemoNotebookInFirestore,
  upsertMethodInFirestore,
  upsertRecordInFirestore,
} from './services/firestoreNotebook';
import { fetchGeminiUsage } from './services/geminiClient';
import {
  hasLegacyLocalData,
  markLegacyLocalDataMigrated,
  readLegacyLocalData,
} from './services/storage';
import { evaluateRecordStatus, isDueForReview, scheduleReview } from './utils/fsrs';
import { AppShell } from './components/AppShell';
import { AuthViews } from './components/AuthViews';

const DashboardView = lazy(() =>
  import('./components/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const NotebookView = lazy(() =>
  import('./components/NotebookView').then((m) => ({ default: m.NotebookView }))
);
const AddMistakeView = lazy(() =>
  import('./components/AddMistakeView').then((m) => ({ default: m.AddMistakeView }))
);
const ErrorDetailView = lazy(() =>
  import('./components/ErrorDetailView').then((m) => ({ default: m.ErrorDetailView }))
);
const ThinkingLabView = lazy(() =>
  import('./components/ThinkingLabView').then((m) => ({ default: m.ThinkingLabView }))
);
const ReviewView = lazy(() =>
  import('./components/ReviewView').then((m) => ({ default: m.ReviewView }))
);
const ProgressView = lazy(() =>
  import('./components/ProgressView').then((m) => ({ default: m.ProgressView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);

function getTimeInTimezone(timezone: string): { dateKey: string; hhmm: string } {
  const now = new Date();
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
    const hour = get('hour') === '24' ? '00' : get('hour');
    return {
      dateKey: `${get('year')}-${get('month')}-${get('day')}`,
      hhmm: `${hour}:${get('minute')}`,
    };
  } catch {
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    return { dateKey: `${y}-${m}-${d}`, hhmm: `${hh}:${mm}` };
  }
}

function formatSyncErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('"error":')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed.error?.toLowerCase().includes('quota exceeded')) {
        return 'Hạn mức đọc/ghi Firestore miễn phí hôm nay đã đạt giới hạn. Hạn mức sẽ tự động đặt lại vào ngày hôm sau.';
      }
      if (parsed.error?.toLowerCase().includes('permission')) {
        return 'Không có quyền thực hiện thao tác dữ liệu này trong Cloud Firestore. Vui lòng kiểm tra phiên đăng nhập Google.';
      }
    } catch {
      // fall through
    }
  }
  return raw || 'Không thể đồng bộ dữ liệu lên Cloud Firestore.';
}

export default function App() {
  const [authStatus, setAuthStatus] = useState<'checking' | 'unauthenticated' | 'authenticated'>(
    'checking'
  );
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [welcomeNotice, setWelcomeNotice] = useState<string | null>(null);
  const [reminderBanner, setReminderBanner] = useState<string | null>(null);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [records, setRecords] = useState<ErrorRecord[]>([]);
  const [methods, setMethods] = useState<MethodLibraryItem[]>([]);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [aiUsage, setAiUsage] = useState<AiUsageSummary | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [legacyAvailable, setLegacyAvailable] = useState(false);

  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [autoAnalyzeId, setAutoAnalyzeId] = useState<string | null>(null);
  const [notebookSearch, setNotebookSearch] = useState('');
  const [notebookSubjectFilter, setNotebookSubjectFilter] = useState('all');
  const [reviewRecordId, setReviewRecordId] = useState<string | undefined>(undefined);
  const [statusTick, setStatusTick] = useState<number>(() => Date.now());

  const recordsRef = useRef<ErrorRecord[]>([]);
  recordsRef.current = records;

  const resetToUnauthenticated = useCallback((notice?: string) => {
    setUser(null);
    setRecords([]);
    setMethods([]);
    setSettings(DEFAULT_SETTINGS);
    setAiUsage(null);
    setSelectedRecordId(null);
    setAutoAnalyzeId(null);
    setActiveNav('dashboard');
    setAuthStatus('unauthenticated');
    setSessionNotice(notice || null);
    setWelcomeNotice(null);
    setReminderBanner(null);
  }, []);

  const refreshUsage = useCallback(async () => {
    try {
      const usage = await fetchGeminiUsage(settings.preferredModel);
      setAiUsage(usage);
    } catch {
      // ignore non-fatal usage poll error
    }
  }, [settings.preferredModel]);

  useEffect(() => {
    setUnauthorizedHandler((msg) => {
      void signOut(auth).catch(() => undefined);
      resetToUnauthenticated(
        msg || 'Phiên đăng nhập Google đã hết hạn. Vui lòng đăng nhập lại.'
      );
    });
    return () => setUnauthorizedHandler(null);
  }, [resetToUnauthenticated]);

  useEffect(() => {
    let activeRun = 0;
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      const runId = ++activeRun;
      if (!firebaseUser) {
        setAuthStatus((prev) => (prev === 'authenticated' ? 'unauthenticated' : 'unauthenticated'));
        setUser(null);
        setRecords([]);
        setMethods([]);
        setSettings(DEFAULT_SETTINGS);
        setAiUsage(null);
        return;
      }

      setAuthStatus('checking');
      setSessionNotice(null);

      void (async () => {
        try {
          // Master Gate: ensure /users/{uid} exists before reading subcollections
          const profile = await ensureUserProfileDoc(firebaseUser);
          if (runId !== activeRun) return;
          setUser(profile.user);
          setSettings(profile.settings);

          const [nb, usage] = await Promise.all([
            loadNotebookForUser(profile.user.id),
            fetchGeminiUsage(profile.settings.preferredModel).catch(() => null),
          ]);
          if (runId !== activeRun) return;

          const now = new Date();
          setRecords(nb.records.map((r) => ({ ...r, status: evaluateRecordStatus(r, now) })));
          setMethods(nb.methods);
          setAiUsage(usage);
          setLegacyAvailable(hasLegacyLocalData());
          setSyncError(null);
          setAuthStatus('authenticated');
        } catch (err) {
          if (runId !== activeRun) return;
          setSyncError(formatSyncErrorMessage(err));
          setAuthStatus('unauthenticated');
          setSessionNotice(formatSyncErrorMessage(err));
        }
      })();
    });

    return () => {
      activeRun += 1;
      unsubscribe();
    };
  }, []);

  // Periodically evaluate due statuses (e.g., 'learning' -> 'due')
  useEffect(() => {
    const id = window.setInterval(() => setStatusTick(Date.now()), 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        setStatusTick(Date.now());
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const normalizedRecords = useMemo(() => {
    const now = new Date(statusTick);
    return records.map((r) => {
      const nextStatus = evaluateRecordStatus(r, now);
      return nextStatus === r.status ? r : { ...r, status: nextStatus };
    });
  }, [records, statusTick]);

  const dueCount = useMemo(
    () =>
      normalizedRecords.filter(
        (r) => !r.archived && isDueForReview(r.reviewCard, new Date(statusTick))
      ).length,
    [normalizedRecords, statusTick]
  );

  // Review reminder scheduler using remindersEnabled, reminderTime, timezone & Notification API
  useEffect(() => {
    if (authStatus !== 'authenticated' || !user) return;
    const checkReminder = () => {
      if (!settings.remindersEnabled || dueCount <= 0) return;
      const { dateKey, hhmm } = getTimeInTimezone(settings.timezone);
      if (hhmm < settings.reminderTime) return;

      const storageKey = `sen_last_reminder_date_${user.id}`;
      try {
        if (window.localStorage.getItem(storageKey) === dateKey) return;
        window.localStorage.setItem(storageKey, dateKey);
      } catch {
        // ignore storage quota errors
      }

      const text = `Đã đến giờ ôn tập (${settings.reminderTime}): bạn có ${dueCount} bài lỗi sai đến hạn ôn FSRS hôm nay.`;
      setReminderBanner(text);

      if (
        settings.browserNotifications &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification('Smart Error Notebook · Nhắc ôn tập', {
            body: text,
          });
        } catch {
          // ignore browser notification constructor errors
        }
      }
    };

    checkReminder();
    const timer = window.setInterval(checkReminder, 30_000);
    return () => window.clearInterval(timer);
  }, [
    authStatus,
    user,
    settings.remindersEnabled,
    settings.reminderTime,
    settings.timezone,
    settings.browserNotifications,
    dueCount,
  ]);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await signOut(auth);
    } catch {
      // clear client state regardless
    } finally {
      setLoggingOut(false);
      resetToUnauthenticated('Bạn đã đăng xuất an toàn.');
    }
  };

  const selectedRecord = useMemo(
    () => normalizedRecords.find((r) => r.id === selectedRecordId) || null,
    [normalizedRecords, selectedRecordId]
  );

  const handleOpenRecord = (id: string) => {
    setSelectedRecordId(id);
    setActiveNav('detail');
  };

  // Server-confirmed create in Firestore: keeps form intact on failure instead of optimistic ghost save
  const handleSaveNewRecord = async (record: ErrorRecord, analyzeImmediately: boolean) => {
    if (!user) throw new Error('Vui lòng đăng nhập Google trước khi lưu bài.');
    setSyncError(null);
    try {
      const savedRaw = await upsertRecordInFirestore(user.id, record);
      const saved = { ...savedRaw, status: evaluateRecordStatus(savedRaw) };
      setRecords((prev) => [saved, ...prev.filter((r) => r.id !== saved.id)]);
      setSelectedRecordId(saved.id);
      if (analyzeImmediately) {
        setAutoAnalyzeId(saved.id);
      }
      setActiveNav('detail');
    } catch (err) {
      const msg = formatSyncErrorMessage(err);
      setSyncError(msg);
      throw new Error(msg);
    }
  };

  // Functional update guard prevents deleted-record resurrection & clobbering newer fields
  const handleUpdateRecord = async (
    recordIdOrUpdated: string | ErrorRecord,
    updater?: (latest: ErrorRecord) => ErrorRecord
  ) => {
    if (!user) return;
    setSyncError(null);
    const targetId =
      typeof recordIdOrUpdated === 'string' ? recordIdOrUpdated : recordIdOrUpdated.id;
    const latest = recordsRef.current.find((r) => r.id === targetId);
    if (!latest) {
      return;
    }

    const nextCandidate =
      typeof recordIdOrUpdated === 'string' && updater
        ? updater(latest)
        : (recordIdOrUpdated as ErrorRecord);

    const finalized: ErrorRecord = {
      ...nextCandidate,
      status: evaluateRecordStatus(nextCandidate),
    };

    try {
      const savedRaw = await upsertRecordInFirestore(user.id, finalized);
      const saved = { ...savedRaw, status: evaluateRecordStatus(savedRaw) };
      setRecords((prev) =>
        prev.some((r) => r.id === saved.id)
          ? prev.map((r) => (r.id === saved.id ? saved : r))
          : prev
      );
    } catch (err) {
      const msg = formatSyncErrorMessage(err);
      setSyncError(msg);
      throw new Error(msg);
    }
  };

  const handleDeleteAttachment = async (recordId: string, attId: string) => {
    if (!user) return;
    setSyncError(null);
    try {
      const updated = await deleteAttachmentFromFirestore(user.id, recordId, attId);
      if (updated) {
        const saved = { ...updated, status: evaluateRecordStatus(updated) };
        setRecords((prev) => prev.map((r) => (r.id === recordId ? saved : r)));
      } else {
        setRecords((prev) =>
          prev.map((r) =>
            r.id === recordId
              ? { ...r, attachments: r.attachments.filter((a) => a.id !== attId) }
              : r
          )
        );
      }
    } catch (err) {
      const msg = formatSyncErrorMessage(err);
      setSyncError(msg);
      throw new Error(msg);
    }
  };

  const handleUpdateRecordMeta = async (
    id: string,
    patch: Partial<Pick<ErrorRecord, 'title' | 'subject' | 'topic' | 'errorCategory' | 'tags'>>
  ) => {
    if (!user) return;
    setSyncError(null);
    const target = recordsRef.current.find((r) => r.id === id);
    if (!target) return;
    const next: ErrorRecord = {
      ...target,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    try {
      const savedRaw = await upsertRecordInFirestore(user.id, next);
      const saved = { ...savedRaw, status: evaluateRecordStatus(savedRaw) };
      setRecords((prev) => prev.map((r) => (r.id === id ? saved : r)));
    } catch (err) {
      setSyncError(formatSyncErrorMessage(err));
    }
  };

  const handleToggleArchive = async (id: string) => {
    if (!user) return;
    setSyncError(null);
    const target = recordsRef.current.find((r) => r.id === id);
    if (!target) return;
    const next: ErrorRecord = {
      ...target,
      archived: !target.archived,
      updatedAt: new Date().toISOString(),
    };
    try {
      const savedRaw = await upsertRecordInFirestore(user.id, next);
      const saved = { ...savedRaw, status: evaluateRecordStatus(savedRaw) };
      setRecords((prev) => prev.map((r) => (r.id === id ? saved : r)));
    } catch (err) {
      setSyncError(formatSyncErrorMessage(err));
    }
  };

  const handleDeleteRecord = async (id: string) => {
    if (!user) return;
    setSyncError(null);
    try {
      await deleteRecordInFirestore(user.id, id);
      setRecords((prev) => prev.filter((r) => r.id !== id));
      if (selectedRecordId === id) {
        setSelectedRecordId(null);
        setActiveNav('notebook');
      }
    } catch (err) {
      setSyncError(formatSyncErrorMessage(err));
    }
  };

  const handleCompleteReview = async (
    recordId: string,
    rating: ReviewRating,
    submittedText: string,
    reflectionNote: string,
    marking?: MarkingResult
  ) => {
    if (!user) return;
    setSyncError(null);
    const rec = recordsRef.current.find((r) => r.id === recordId);
    if (!rec) return;

    const { nextCard } = scheduleReview(rec.reviewCard, rating);
    const outcome: 'correct' | 'partial' | 'incorrect' = marking
      ? marking.outcome
      : rating === 'again'
        ? 'incorrect'
        : rating === 'hard'
          ? 'partial'
          : 'correct';

    const newLog = {
      id: `log-${Date.now()}`,
      rating,
      outcome,
      feedback:
        reflectionNote.trim() ||
        marking?.repairGuidance ||
        `Hoàn thành lượt ôn tập (đánh giá: ${rating}).`,
      submittedText: submittedText || undefined,
      marking,
      reflectionNote: reflectionNote.trim() || undefined,
      reviewedAt: new Date().toISOString(),
    };

    const updated: ErrorRecord = {
      ...rec,
      reviewCard: nextCard,
      reviewLogs: [newLog, ...rec.reviewLogs],
      reoccurrenceCount:
        rating === 'again' ? rec.reoccurrenceCount + 1 : rec.reoccurrenceCount,
      updatedAt: new Date().toISOString(),
    };
    const finalized: ErrorRecord = {
      ...updated,
      status: evaluateRecordStatus(updated),
    };

    try {
      const savedRaw = await upsertRecordInFirestore(user.id, finalized);
      const saved = { ...savedRaw, status: evaluateRecordStatus(savedRaw) };
      setRecords((prev) => prev.map((r) => (r.id === recordId ? saved : r)));
    } catch (err) {
      setSyncError(formatSyncErrorMessage(err));
    }
  };

  const handleSaveMethodToLibrary = async (method: MethodLibraryItem) => {
    if (!user) return;
    setSyncError(null);
    if (methods.some((m) => m.title === method.title)) return;
    try {
      const saved = await upsertMethodInFirestore(user.id, method);
      setMethods((prev) => [saved, ...prev]);
    } catch (err) {
      setSyncError(formatSyncErrorMessage(err));
    }
  };

  const handleDeleteMethod = async (methodId: string) => {
    if (!user) return;
    setSyncError(null);
    try {
      await deleteMethodInFirestore(user.id, methodId);
      setMethods((prev) => prev.filter((m) => m.id !== methodId));
    } catch (err) {
      const msg = formatSyncErrorMessage(err);
      setSyncError(msg);
      throw new Error(msg);
    }
  };

  const handleLinkMethodToError = async (methodId: string, errorId: string) => {
    if (!user) return;
    setSyncError(null);
    const target = methods.find((m) => m.id === methodId);
    if (!target || target.linkedErrorIds.includes(errorId)) return;
    const next: MethodLibraryItem = {
      ...target,
      linkedErrorIds: [...target.linkedErrorIds, errorId],
      updatedAt: new Date().toISOString(),
    };
    try {
      const saved = await upsertMethodInFirestore(user.id, next);
      setMethods((prev) => prev.map((m) => (m.id === methodId ? saved : m)));
    } catch (err) {
      setSyncError(formatSyncErrorMessage(err));
    }
  };

  const handleUpdateSettings = async (
    nextOrUpdater: UserSettings | ((prev: UserSettings) => UserSettings)
  ): Promise<void> => {
    if (!user) return;
    setSyncError(null);
    const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(settings) : nextOrUpdater;
    try {
      const res = await saveUserProfileAndSettings(user.id, { settings: next });
      setSettings(res.settings);
    } catch (err) {
      const msg = formatSyncErrorMessage(err);
      setSyncError(msg);
      throw new Error(msg);
    }
  };

  const handleUpdateProfile = async (fullName: string, nextSettings?: UserSettings) => {
    if (!user) return;
    setSyncError(null);
    try {
      const res = await saveUserProfileAndSettings(user.id, {
        fullName,
        settings: nextSettings || settings,
      });
      if (res.fullName) {
        setUser((prev) => (prev ? { ...prev, fullName: res.fullName! } : prev));
      }
      setSettings(res.settings);
    } catch (err) {
      const msg = formatSyncErrorMessage(err);
      setSyncError(msg);
      throw new Error(msg);
    }
  };

  const handleImportBackup = async (
    data: {
      records: ErrorRecord[];
      methods: MethodLibraryItem[];
      settings: UserSettings;
    },
    mode: 'merge' | 'replace' = 'merge'
  ): Promise<void> => {
    if (!user) return;
    setSyncError(null);
    try {
      const res = await importOrSeedNotebookInFirestore(user.id, {
        records: data.records,
        methods: data.methods,
        settings: data.settings,
        currentSettings: settings,
        mode,
      });
      setRecords(res.records.map((r) => ({ ...r, status: evaluateRecordStatus(r) })));
      setMethods(res.methods);
      setSettings(res.settings);
    } catch (err) {
      const msg = formatSyncErrorMessage(err);
      setSyncError(msg);
      throw new Error(msg);
    }
  };

  const handleSeedDemo = async (mode: 'merge' | 'replace' = 'merge'): Promise<void> => {
    if (!user) return;
    setSyncError(null);
    try {
      const res = await seedDemoNotebookInFirestore(user.id, settings, mode);
      setRecords(res.records.map((r) => ({ ...r, status: evaluateRecordStatus(r) })));
      setMethods(res.methods);
      setSettings(res.settings);
      setWelcomeNotice('Đã nạp bộ 3 lỗi sai mẫu vào sổ tay Cloud Firestore của bạn.');
    } catch (err) {
      const msg = formatSyncErrorMessage(err);
      setSyncError(msg);
      throw new Error(msg);
    }
  };

  const handleImportLegacyLocal = async (mode: 'merge' | 'replace' = 'merge'): Promise<void> => {
    const legacy = readLegacyLocalData();
    if (!legacy) {
      setLegacyAvailable(false);
      return;
    }
    await handleImportBackup(legacy, mode);
    markLegacyLocalDataMigrated();
    setLegacyAvailable(false);
    setWelcomeNotice('Đã nhập sổ tay cũ trên trình duyệt vào Cloud Firestore của bạn.');
  };

  const handleClearAll = async (): Promise<void> => {
    if (!user) return;
    setSyncError(null);
    try {
      const res = await clearAllNotebookInFirestore(user.id, user.fullName);
      setRecords(res.records);
      setMethods(res.methods);
      setSettings(res.settings);
      setSelectedRecordId(null);
    } catch (err) {
      const msg = formatSyncErrorMessage(err);
      setSyncError(msg);
      throw new Error(msg);
    }
  };

  const handleGlobalSearch = (q: string) => {
    setNotebookSearch(q);
    setNotebookSubjectFilter('all');
    setActiveNav('notebook');
  };

  if (authStatus === 'checking') {
    return (
      <div className="min-h-screen bg-[#F7F6ED] text-[#23352A] flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-sm font-medium text-[#173D24]">
          <Loader2 className="w-5 h-5 animate-spin text-[#245A2E]" aria-hidden="true" />
          <span>Đang kiểm tra phiên đăng nhập và kết nối Cloud Firestore...</span>
        </div>
      </div>
    );
  }

  if (authStatus !== 'authenticated' || !user) {
    return <AuthViews sessionNotice={sessionNotice} />;
  }

  return (
    <AppShell
      activeNav={activeNav}
      onNavigate={(nav) => {
        if (nav !== 'review') setReviewRecordId(undefined);
        if (nav === 'notebook') {
          setNotebookSubjectFilter('all');
        }
        if (nav === 'settings') {
          void refreshUsage();
        }
        setActiveNav(nav);
      }}
      dueCount={dueCount}
      searchQuery={notebookSearch}
      onSearchSubmit={handleGlobalSearch}
      displayName={settings.displayName || user.fullName}
      userEmail={user.email}
      onLogout={handleLogout}
      loggingOut={loggingOut}
    >
      {reminderBanner && (
        <div
          role="status"
          className="mb-5 p-4 rounded-xl bg-[#B98532]/10 border border-[#B98532]/35 text-sm text-[#23352A] flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#B98532] shrink-0" aria-hidden="true" />
            <span>{reminderBanner}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setReminderBanner(null);
                setActiveNav('review');
              }}
              className="px-3 py-1.5 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-xs font-semibold cursor-pointer"
            >
              Ôn ngay
            </button>
            <button
              type="button"
              onClick={() => setReminderBanner(null)}
              aria-label="Đóng nhắc nhở"
              className="p-1 text-[#718071] hover:text-[#23352A] cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {syncError && (
        <div
          role="alert"
          className="mb-6 p-3.5 rounded-xl bg-[#B84B43]/10 border border-[#B84B43]/30 text-sm text-[#B84B43] flex items-center justify-between gap-3"
        >
          <span>{syncError}</span>
          <button
            type="button"
            onClick={() => setSyncError(null)}
            aria-label="Đóng thông báo lỗi"
            className="p-1 hover:opacity-75 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <Suspense
        fallback={
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-[#718071]">
            <Loader2 className="w-4 h-4 animate-spin text-[#245A2E]" aria-hidden="true" />
            <span>Đang mở trang...</span>
          </div>
        }
      >
        {activeNav === 'dashboard' && (
          <DashboardView
            displayName={settings.displayName || user.fullName}
            records={normalizedRecords}
            welcomeNotice={welcomeNotice}
            hasLegacyLocal={legacyAvailable}
            onNavigate={setActiveNav}
            onOpenRecord={handleOpenRecord}
            onStartReview={(id) => {
              setReviewRecordId(id);
              setActiveNav('review');
            }}
            onSeedDemo={handleSeedDemo}
            onImportLegacyLocal={handleImportLegacyLocal}
          />
        )}

        {activeNav === 'notebook' && (
          <NotebookView
            key={`${notebookSearch}::${notebookSubjectFilter}`}
            records={normalizedRecords}
            subjects={settings.subjects}
            initialSearchQuery={notebookSearch}
            initialSubjectFilter={notebookSubjectFilter}
            onOpenRecord={handleOpenRecord}
            onAddNew={() => setActiveNav('add')}
            onUpdateRecordMeta={handleUpdateRecordMeta}
            onToggleArchive={handleToggleArchive}
            onDeleteRecord={handleDeleteRecord}
          />
        )}

        {activeNav === 'add' && (
          <AddMistakeView
            subjects={settings.subjects}
            preferredModel={settings.preferredModel}
            onAiUsed={refreshUsage}
            onCancel={() => setActiveNav('dashboard')}
            onSaveRecord={handleSaveNewRecord}
          />
        )}

        {activeNav === 'detail' && selectedRecord && (
          <ErrorDetailView
            key={selectedRecord.id}
            record={selectedRecord}
            preferredDepth={settings.preferredDepth}
            thinkingLevel={settings.thinkingLevel}
            preferredModel={settings.preferredModel}
            autoTriggerAnalysis={autoAnalyzeId === selectedRecord.id}
            onClearAutoTrigger={() => setAutoAnalyzeId(null)}
            onAiUsed={refreshUsage}
            onBack={() => setActiveNav('notebook')}
            onUpdateRecord={handleUpdateRecord}
            onDeleteAttachment={handleDeleteAttachment}
            onToggleArchive={handleToggleArchive}
            onSaveMethodToLibrary={handleSaveMethodToLibrary}
            savedMethodTitles={methods.map((m) => m.title)}
          />
        )}

        {activeNav === 'thinking-lab' && (
          <ThinkingLabView
            records={normalizedRecords}
            methods={methods}
            subjects={settings.subjects}
            dismissedInsights={settings.dismissedCrossInsights}
            onDismissInsight={(id) =>
              void handleUpdateSettings((prev) => ({
                ...prev,
                dismissedCrossInsights: [...prev.dismissedCrossInsights, id],
              }))
            }
            onOpenRecord={handleOpenRecord}
            onAddMethod={handleSaveMethodToLibrary}
            onDeleteMethod={handleDeleteMethod}
            onLinkMethodToError={handleLinkMethodToError}
          />
        )}

        {activeNav === 'review' && (
          <ReviewView
            records={normalizedRecords}
            initialSelectedRecordId={reviewRecordId}
            preferredModel={settings.preferredModel}
            onAiUsed={refreshUsage}
            onCompleteReview={handleCompleteReview}
            onOpenRecord={handleOpenRecord}
          />
        )}

        {activeNav === 'progress' && (
          <ProgressView
            records={normalizedRecords}
            onDrillDownSubject={(subj) => {
              setNotebookSubjectFilter(subj);
              setNotebookSearch('');
              setActiveNav('notebook');
            }}
          />
        )}

        {activeNav === 'settings' && (
          <SettingsView
            user={user}
            settings={settings}
            records={normalizedRecords}
            methods={methods}
            aiUsage={aiUsage}
            onRefreshUsage={refreshUsage}
            onUpdateSettings={handleUpdateSettings}
            onUpdateProfile={handleUpdateProfile}
            onLogout={handleLogout}
            onImportBackup={handleImportBackup}
            onRestoreDemo={handleSeedDemo}
            onClearAll={handleClearAll}
          />
        )}
      </Suspense>
    </AppShell>
  );
}
