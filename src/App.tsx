/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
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
import {
  clearAllNotebookApi,
  createRecordApi,
  deleteRecordApi,
  fetchCurrentUser,
  fetchNotebook,
  importNotebookApi,
  logoutAccount,
  saveMethodApi,
  seedDemoNotebookApi,
  setUnauthorizedHandler,
  updateRecordApi,
  updateSettingsApi,
  updateUserProfile,
} from './services/apiClient';
import { fetchGeminiUsage } from './services/geminiClient';
import {
  hasLegacyLocalData,
  markLegacyLocalDataMigrated,
  readLegacyLocalData,
} from './services/storage';
import { evaluateRecordStatus, isDueForReview, scheduleReview } from './utils/fsrs';
import { AppShell } from './components/AppShell';
import { AuthViews } from './components/AuthViews';
import { DashboardView } from './components/DashboardView';
import { NotebookView } from './components/NotebookView';
import { AddMistakeView } from './components/AddMistakeView';
import { ErrorDetailView } from './components/ErrorDetailView';
import { ThinkingLabView } from './components/ThinkingLabView';
import { ReviewView } from './components/ReviewView';
import { ProgressView } from './components/ProgressView';
import { SettingsView } from './components/SettingsView';

export default function App() {
  const [authStatus, setAuthStatus] = useState<'checking' | 'unauthenticated' | 'authenticated'>(
    'checking'
  );
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [welcomeNotice, setWelcomeNotice] = useState<string | null>(null);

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

  const resetToUnauthenticated = useCallback((notice?: string) => {
    setUser(null);
    setRecords([]);
    setMethods([]);
    setSettings(DEFAULT_SETTINGS);
    setAiUsage(null);
    setSelectedRecordId(null);
    setAutoAnalyzeId(null);
    setActiveNav('dashboard');
    setAuthMode('login');
    setAuthStatus('unauthenticated');
    setSessionNotice(notice || null);
    setWelcomeNotice(null);
  }, []);

  const refreshUsage = useCallback(async () => {
    try {
      const usage = await fetchGeminiUsage();
      setAiUsage(usage);
    } catch {
      // ignore non-fatal usage poll error
    }
  }, []);

  const loadAuthenticatedWorkspace = useCallback(async () => {
    const [nb, usage] = await Promise.all([fetchNotebook(), fetchGeminiUsage()]);
    setRecords(nb.records);
    setMethods(nb.methods);
    setSettings(nb.settings);
    setAiUsage(usage);
    setLegacyAvailable(hasLegacyLocalData());
    setSyncError(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler((msg) => {
      resetToUnauthenticated(
        msg || 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
      );
    });
    return () => setUnauthorizedHandler(null);
  }, [resetToUnauthenticated]);

  useEffect(() => {
    let cancelled = false;
    async function initSession() {
      try {
        const me = await fetchCurrentUser();
        if (cancelled) return;
        setUser(me.user);
        setSettings(me.settings);
        await loadAuthenticatedWorkspace();
        if (cancelled) return;
        setAuthStatus('authenticated');
      } catch {
        if (cancelled) return;
        setAuthStatus('unauthenticated');
      }
    }
    void initSession();
    return () => {
      cancelled = true;
    };
  }, [loadAuthenticatedWorkspace]);

  const handleAuthSuccess = async (data: {
    user: AuthUser;
    settings: UserSettings;
    notice?: string;
  }) => {
    setUser(data.user);
    setSettings(data.settings);
    setSessionNotice(null);
    setWelcomeNotice(data.notice || null);
    try {
      await loadAuthenticatedWorkspace();
    } catch (err) {
      setSyncError((err as Error).message);
    }
    setAuthStatus('authenticated');
    setActiveNav('dashboard');
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logoutAccount();
    } catch {
      // clear client state regardless
    } finally {
      setLoggingOut(false);
      resetToUnauthenticated('Bạn đã đăng xuất an toàn.');
    }
  };

  const dueCount = useMemo(
    () => records.filter((r) => !r.archived && isDueForReview(r.reviewCard)).length,
    [records]
  );

  const selectedRecord = useMemo(
    () => records.find((r) => r.id === selectedRecordId) || null,
    [records, selectedRecordId]
  );

  const handleOpenRecord = (id: string) => {
    setSelectedRecordId(id);
    setActiveNav('detail');
  };

  const handleSaveNewRecord = async (record: ErrorRecord, analyzeImmediately: boolean) => {
    setSyncError(null);
    setRecords((prev) => [record, ...prev]);
    setSelectedRecordId(record.id);
    if (analyzeImmediately) {
      setAutoAnalyzeId(record.id);
    }
    setActiveNav('detail');
    try {
      await createRecordApi(record);
    } catch (err) {
      setSyncError((err as Error).message);
    }
  };

  const handleUpdateRecord = async (updated: ErrorRecord) => {
    setSyncError(null);
    const recalculatedStatus = evaluateRecordStatus(updated);
    const finalized: ErrorRecord = {
      ...updated,
      status: recalculatedStatus,
    };
    setRecords((prev) => prev.map((r) => (r.id === finalized.id ? finalized : r)));
    try {
      await updateRecordApi(finalized);
    } catch (err) {
      setSyncError((err as Error).message);
    }
  };

  const handleUpdateRecordMeta = async (
    id: string,
    patch: Partial<Pick<ErrorRecord, 'title' | 'subject' | 'topic' | 'errorCategory' | 'tags'>>
  ) => {
    setSyncError(null);
    const target = records.find((r) => r.id === id);
    if (!target) return;
    const next: ErrorRecord = {
      ...target,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    setRecords((prev) => prev.map((r) => (r.id === id ? next : r)));
    try {
      await updateRecordApi(next);
    } catch (err) {
      setSyncError((err as Error).message);
    }
  };

  const handleToggleArchive = async (id: string) => {
    setSyncError(null);
    const target = records.find((r) => r.id === id);
    if (!target) return;
    const next: ErrorRecord = {
      ...target,
      archived: !target.archived,
      updatedAt: new Date().toISOString(),
    };
    setRecords((prev) => prev.map((r) => (r.id === id ? next : r)));
    try {
      await updateRecordApi(next);
    } catch (err) {
      setSyncError((err as Error).message);
    }
  };

  const handleDeleteRecord = async (id: string) => {
    setSyncError(null);
    setRecords((prev) => prev.filter((r) => r.id !== id));
    if (selectedRecordId === id) {
      setSelectedRecordId(null);
      setActiveNav('notebook');
    }
    try {
      await deleteRecordApi(id);
    } catch (err) {
      setSyncError((err as Error).message);
    }
  };

  const handleCompleteReview = async (
    recordId: string,
    rating: ReviewRating,
    submittedText: string,
    reflectionNote: string,
    marking?: MarkingResult
  ) => {
    setSyncError(null);
    const rec = records.find((r) => r.id === recordId);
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

    setRecords((prev) => prev.map((r) => (r.id === recordId ? finalized : r)));
    try {
      await updateRecordApi(finalized);
    } catch (err) {
      setSyncError((err as Error).message);
    }
  };

  const handleSaveMethodToLibrary = async (method: MethodLibraryItem) => {
    setSyncError(null);
    if (methods.some((m) => m.title === method.title)) return;
    setMethods((prev) => [method, ...prev]);
    try {
      await saveMethodApi(method);
    } catch (err) {
      setSyncError((err as Error).message);
    }
  };

  const handleLinkMethodToError = async (methodId: string, errorId: string) => {
    setSyncError(null);
    const target = methods.find((m) => m.id === methodId);
    if (!target || target.linkedErrorIds.includes(errorId)) return;
    const next: MethodLibraryItem = {
      ...target,
      linkedErrorIds: [...target.linkedErrorIds, errorId],
      updatedAt: new Date().toISOString(),
    };
    setMethods((prev) => prev.map((m) => (m.id === methodId ? next : m)));
    try {
      await saveMethodApi(next);
    } catch (err) {
      setSyncError((err as Error).message);
    }
  };

  const handleUpdateSettings = async (
    nextOrUpdater: UserSettings | ((prev: UserSettings) => UserSettings)
  ) => {
    setSyncError(null);
    const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(settings) : nextOrUpdater;
    setSettings(next);
    try {
      const res = await updateSettingsApi(next);
      if (res.user) setUser(res.user);
    } catch (err) {
      setSyncError((err as Error).message);
    }
  };

  const handleUpdateProfile = async (fullName: string, nextSettings: UserSettings) => {
    const res = await updateUserProfile({ fullName, settings: nextSettings });
    setUser(res.user);
    setSettings(res.settings);
  };

  const handleImportBackup = async (data: {
    records: ErrorRecord[];
    methods: MethodLibraryItem[];
    settings: UserSettings;
  }) => {
    setSyncError(null);
    try {
      const res = await importNotebookApi(data);
      setRecords(res.records);
      setMethods(res.methods);
      setSettings(res.settings);
    } catch (err) {
      setSyncError((err as Error).message);
    }
  };

  const handleSeedDemo = async () => {
    setSyncError(null);
    try {
      const res = await seedDemoNotebookApi();
      setRecords(res.records);
      setMethods(res.methods);
      setSettings(res.settings);
      setWelcomeNotice('Đã nạp 3 lỗi sai mẫu vào sổ tay riêng của bạn.');
    } catch (err) {
      setSyncError((err as Error).message);
    }
  };

  const handleImportLegacyLocal = async () => {
    const legacy = readLegacyLocalData();
    if (!legacy) {
      setLegacyAvailable(false);
      return;
    }
    await handleImportBackup(legacy);
    markLegacyLocalDataMigrated();
    setLegacyAvailable(false);
    setWelcomeNotice('Đã nhập toàn bộ sổ tay cũ trên trình duyệt vào tài khoản của bạn.');
  };

  const handleClearAll = async () => {
    setSyncError(null);
    try {
      const res = await clearAllNotebookApi();
      setRecords(res.records);
      setMethods(res.methods);
      setSettings(res.settings);
      setSelectedRecordId(null);
    } catch (err) {
      setSyncError((err as Error).message);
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
          <span>Đang kiểm tra phiên đăng nhập sổ tay...</span>
        </div>
      </div>
    );
  }

  if (authStatus !== 'authenticated' || !user) {
    return (
      <AuthViews
        mode={authMode}
        onSwitchMode={setAuthMode}
        sessionNotice={sessionNotice}
        onAuthSuccess={handleAuthSuccess}
      />
    );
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
      {syncError && (
        <div
          role="alert"
          className="mb-6 p-3.5 rounded-xl bg-[#B84B43]/10 border border-[#B84B43]/30 text-sm text-[#B84B43]"
        >
          {syncError}
        </div>
      )}

      {activeNav === 'dashboard' && (
        <DashboardView
          displayName={settings.displayName || user.fullName}
          records={records}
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
          records={records}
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
          onToggleArchive={handleToggleArchive}
          onSaveMethodToLibrary={handleSaveMethodToLibrary}
          savedMethodTitles={methods.map((m) => m.title)}
        />
      )}

      {activeNav === 'thinking-lab' && (
        <ThinkingLabView
          records={records}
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
          onLinkMethodToError={handleLinkMethodToError}
        />
      )}

      {activeNav === 'review' && (
        <ReviewView
          records={records}
          initialSelectedRecordId={reviewRecordId}
          preferredModel={settings.preferredModel}
          onAiUsed={refreshUsage}
          onCompleteReview={handleCompleteReview}
          onOpenRecord={handleOpenRecord}
        />
      )}

      {activeNav === 'progress' && (
        <ProgressView
          records={records}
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
          records={records}
          methods={methods}
          aiUsage={aiUsage}
          onRefreshUsage={refreshUsage}
          onUpdateSettings={(next) => void handleUpdateSettings(next)}
          onUpdateProfile={handleUpdateProfile}
          onLogout={handleLogout}
          onImportBackup={(data) => void handleImportBackup(data)}
          onRestoreDemo={() => void handleSeedDemo()}
          onClearAll={() => void handleClearAll()}
        />
      )}
    </AppShell>
  );
}
