import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  BookmarkPlus,
  BookOpen,
  Brain,
  ChevronDown,
  ClipboardCheck,
  Download,
  FileText,
  FolderKanban,
  Home,
  Layers,
  LayoutGrid,
  Loader2,
  Maximize2,
  MessageCircle,
  MessageSquare,
  Minimize2,
  MoreHorizontal,
  Network,
  PanelLeft,
  Pencil,
  Pin,
  RotateCcw,
  ScanText,
  Search,
  Settings,
  SquarePen,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  P2PCodeSyncClient,
  detectLocalDevice,
  exportConversationToMarkdown,
  flushOfflineQueue,
  isCardDue,
  type HandoffStatePayload,
  type P2PSyncSnapshot,
  type SyncEnvelope,
} from '@core/index.js';
import {
  ApprenticeAvatar,
  ApprenticeMark,
  getKnowledgeStage,
} from './components/ApprenticeAvatar/ApprenticeAvatar.js';
import { GeFeraMonogram, GeFeraWordmark } from './components/Brand/GeFeraWordmark.js';
import { HomeChat } from './components/HomeChat/HomeChat.js';
import { MobileDrawer } from './components/Mobile/MobileDrawer.js';
import type { SettingsTab } from './components/Modals/SettingsModal.js';

const BrainGraph = lazy(() =>
  import('./components/BrainGraph/BrainGraph.js').then((m) => ({ default: m.BrainGraph }))
);
const CaptureReviewDrawer = lazy(() =>
  import('./components/Capture/CaptureReviewDrawer.js').then((m) => ({
    default: m.CaptureReviewDrawer,
  }))
);
const ChatPanel = lazy(() =>
  import('./components/ChatPanel/ChatPanel.js').then((m) => ({ default: m.ChatPanel }))
);
const CourseWorkspace = lazy(() =>
  import('./components/CourseWorkspace/CourseWorkspace.js').then((m) => ({
    default: m.CourseWorkspace,
  }))
);
const ExamPanel = lazy(() =>
  import('./components/ExamPanel/ExamPanel.js').then((m) => ({ default: m.ExamPanel }))
);
const MobileHubView = lazy(() =>
  import('./components/Mobile/MobileHubView.js').then((m) => ({ default: m.MobileHubView }))
);
const NewSessionModal = lazy(() =>
  import('./components/Modals/NewSessionModal.js').then((m) => ({ default: m.NewSessionModal }))
);
const ResetBrainModal = lazy(() =>
  import('./components/Modals/ResetBrainModal.js').then((m) => ({ default: m.ResetBrainModal }))
);
const SettingsModal = lazy(() =>
  import('./components/Modals/SettingsModal.js').then((m) => ({ default: m.SettingsModal }))
);
const ReaderWorkspace = lazy(() =>
  import('./components/ReaderWorkspace/ReaderWorkspace.js').then((m) => ({
    default: m.ReaderWorkspace,
  }))
);
const ReviewCenterDrawer = lazy(() =>
  import('./components/Review/ReviewCenterDrawer.js').then((m) => ({
    default: m.ReviewCenterDrawer,
  }))
);
const QuickSearchModal = lazy(() =>
  import('./components/Search/QuickSearchModal.js').then((m) => ({ default: m.QuickSearchModal }))
);

function ViewFallback() {
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center">
      <Loader2 className="h-5 w-5 animate-spin text-[#9b938b]" />
    </div>
  );
}
import {
  isTauriRuntime,
  setDesktopAlwaysOnTop,
  setDesktopZoom,
  subscribeAndroidBackButton,
  subscribeCrossWindowSync,
  subscribeDesktopZoomChanged,
  subscribeMiniWindowClosed,
  toggleDesktopMiniWindow,
} from './platform/desktop.js';
import { useI18n } from './i18n/index.js';
import { useMobileComposerLift } from './hooks/useMobileComposerLift.js';
import { PRESET_SCENARIOS } from './presets/index.js';
import { useAppStore, type AppView } from './store/useAppStore.js';
import type { HomeConversation } from './store/db.js';

const DEFAULT_BRAIN_WIDTH = 420;
const MIN_BRAIN_WIDTH = 280;
const MIN_CENTER_WIDTH = 360;
const BRAIN_WIDTH_STORAGE_KEY = 'ea_brain_panel_width';

const VIEW_ORDER: Record<AppView, number> = {
  today: 0,
  courses: 1,
  reader: 2,
  apprentice: 3,
  hub: 4,
};
const MOBILE_VIEW_ORDER: Record<AppView, number> = {
  today: 0,
  apprentice: 1,
  hub: 2,
  courses: 3,
  reader: 4,
};
const MOBILE_DOCK_SLOTS = ['today', 'apprentice', 'hub'] as const;
const VIEW_SLIDE_DURATION_MS = 430;

function loadInitialBrainWidth(): number {
  if (typeof window === 'undefined') return DEFAULT_BRAIN_WIDTH;
  try {
    const raw = window.localStorage.getItem(BRAIN_WIDTH_STORAGE_KEY);
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isFinite(parsed) && parsed >= MIN_BRAIN_WIDTH) {
      return Math.round(parsed);
    }
  } catch {
    // ignore storage access errors
  }
  return DEFAULT_BRAIN_WIDTH;
}

export default function App() {
  const {
    initialized,
    courses,
    sessions,
    documents,
    annotations,
    captures,
    connections,
    dismissedConnectionKeys,
    reviewCards,
    dismissedReviewIds,
    artifacts,
    homeConversations,
    activeHomeConversationId,
    homeMessages,
    syncOfflineQueue,
    syncConflicts,
    activeView,
    activeCourseId,
    activeDocumentId,
    readerTargetLocation,
    activeSessionId,
    activeCaptureId,
    settings,
    activeTab,
    isTeaching,
    isExamining,
    isGeneratingQuestions,
    isExtractingOutline,
    isAssistingReader,
    routingHomeByConv,
    homeRoutingStageByConv,
    streamingHomeReplyByConv,
    isAnalyzingCapture,
    streamingCapture,
    streamingTeachingReply,
    errorBanner,
    highlightedMessageId,
    highlightedNodeId,
    activeBlamedRuleIds,
    activeBlamedConceptIds,
    selectedQuestionId,
    draftTeachingText,
    init,
    syncFromStorage,
    setActiveView,
    setActiveTab,
    setDraftTeachingText,
    clearError,
    sendHomeMessage,
    stopHomeMessage,
    regenerateHomeMessage,
    editAndResendHomeMessage,
    selectHomeConversation,
    startNewHomeConversation,
    togglePinHomeConversation,
    renameHomeConversation,
    deleteHomeConversation,
    clearHomeMessages,
    buildWorkspaceSnapshot,
    receiveSyncEnvelope,
    resolveSyncConflict,
    queueSyncEnvelope,
    setSyncOfflineQueue,
    saveStudioArtifact,
    polishStudioArtifact,
    generateCourseExamQuestions,
    runCourseExamQuestion,
    selectCourse,
    createCourse,
    updateCourse,
    deleteCourse,
    openDocumentInReader,
    getDocumentBlob,
    assistReaderSelection,
    addAnnotation,
    updateAnnotation,
    deleteAnnotation,
    addConnection,
    deleteConnection,
    dismissAutoConnection,
    addQuickNoteCapture,
    openCaptureInspector,
    captureBoardImage,
    updateCapture,
    checkHandwritingSketch,
    launchApprenticeFromCapture,
    deleteCapture,
    gradeReviewCard,
    dismissReviewCard,
    deleteReviewCard,
    updateReviewCard,
    addReviewCardFromChat,
    importReviewCards,
    launchApprenticeFromDocument,
    selectSession,
    createSessionFromPreset,
    createFreeTalkSession,
    createCustomSession,
    attachDocumentsToSession,
    extractOutlinesForSession,
    removeDocument,
    deleteSession,
    togglePinSession,
    renameSession,
    setSessionCourse,
    updateBrainConcept,
    deleteBrainConcept,
    updateBrainRule,
    deleteBrainRule,
    resetSessionsByIds,
    sendTeaching,
    stopTeaching,
    runExam,
    generateExamQuestionFromBrain,
    addCustomQuestion,
    updateExamQuestion,
    deleteExamQuestion,
    runAllUnpassedExams,
    selectQuestion,
    focusMessage,
    clearHighlightedMessage,
    focusGraphNode,
    updateSettings,
    switchApiProfile,
    testConnection,
    exportActiveSessionJson,
    importSessionJson,
    getStorageBreakdown,
    exportFullWorkspaceJson,
    importFullWorkspaceJson,
  } = useAppStore();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [chatHistoryOpen, setChatHistoryOpen] = useState(false);
  const chatHoverTimerRef = useRef<number | null>(null);
  const [chatActionMenu, setChatActionMenu] = useState<{
    convId: string;
    top: number;
    left: number;
  } | null>(null);
  const [renamingHomeConvId, setRenamingHomeConvId] = useState<string | null>(null);
  const [renamingHomeConvTitle, setRenamingHomeConvTitle] = useState('');
  const chatActionMenuRef = useRef<HTMLDivElement | null>(null);
  const cancelHomeRenameRef = useRef(false);
  const chatDrawerLockRef = useRef(false);
  chatDrawerLockRef.current = Boolean(chatActionMenu || renamingHomeConvId);
  const [brainPanelOpen, setBrainPanelOpen] = useState(false);
  const [userToggledBrain, setUserToggledBrain] = useState(false);
  const [brainWidth, setBrainWidth] = useState<number>(loadInitialBrainWidth);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );
  const [isResizingBrain, setIsResizingBrain] = useState(false);
  const [brainResizeTick, setBrainResizeTick] = useState(0);
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [landingDraft, setLandingDraft] = useState('');
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [mobileKeyboardOpen, setMobileKeyboardOpen] = useState(false);
  const [mobileDockAnchorY, setMobileDockAnchorY] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerHeight : 800
  );
  const [dockDragX, setDockDragX] = useState(0);
  const [dockDragging, setDockDragging] = useState(false);
  const dockTrackRef = useRef<HTMLDivElement | null>(null);
  const dockSwipeStartRef = useRef<{ x: number; y: number; activeIndex: number } | null>(null);
  const suppressDockClickRef = useRef(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');
  const openSettings = (tab: SettingsTab = 'general') => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  };
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [reviewCenterOpen, setReviewCenterOpen] = useState(false);
  const [mountedModals, setMountedModals] = useState({
    newSession: false,
    reset: false,
    settings: false,
    review: false,
    capture: false,
    search: false,
  });
  useEffect(() => {
    setMountedModals((prev) => {
      const next = {
        newSession: prev.newSession || newModalOpen,
        reset: prev.reset || resetModalOpen,
        settings: prev.settings || settingsOpen,
        review: prev.review || reviewCenterOpen,
        capture: prev.capture || Boolean(activeCaptureId || streamingCapture),
        search: prev.search || quickSearchOpen,
      };
      if (
        next.newSession === prev.newSession &&
        next.reset === prev.reset &&
        next.settings === prev.settings &&
        next.review === prev.review &&
        next.capture === prev.capture &&
        next.search === prev.search
      ) {
        return prev;
      }
      return next;
    });
  }, [newModalOpen, resetModalOpen, settingsOpen, reviewCenterOpen, activeCaptureId, streamingCapture, quickSearchOpen]);
  const [chatArchivePickerOpen, setChatArchivePickerOpen] = useState(false);
  const [renamingSessionId, setRenamingSessionId] = useState<string | null>(null);
  const [renamingSessionTitle, setRenamingSessionTitle] = useState('');
  const [sessionActionMenu, setSessionActionMenu] = useState<{
    sessionId: string;
    top: number;
    left: number;
  } | null>(null);
  const sessionActionMenuRef = useRef<HTMLDivElement | null>(null);
  const [railArchiveMenu, setRailArchiveMenu] = useState<{
    top: number;
    left: number;
  } | null>(null);
  const railArchiveMenuRef = useRef<HTMLDivElement | null>(null);
  const cancelSessionRenameRef = useRef(false);
  const [sessionCourseMenuOpen, setSessionCourseMenuOpen] = useState(false);
  const [sessionCourseMenuAlign, setSessionCourseMenuAlign] = useState<'left' | 'right'>('left');
  const sessionCourseMenuRef = useRef<HTMLDivElement | null>(null);
  const viewHistoryRef = useRef<AppView[]>([]);
  const prevActiveViewRef = useRef<AppView>(activeView);
  const poppingHistoryRef = useRef(false);
  const lastBackPressAtRef = useRef(0);
  const backExitToastTimerRef = useRef<number | null>(null);
  const androidBackHandlerRef = useRef<() => boolean>(() => false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const syncClientRef = useRef<P2PCodeSyncClient | null>(null);
  if (!syncClientRef.current) {
    const dev = detectLocalDevice(isTauriRuntime());
    syncClientRef.current = new P2PCodeSyncClient({
      deviceName: dev.name,
      platform: dev.platform,
    });
  }
  const [syncState, setSyncState] = useState<P2PSyncSnapshot>(() =>
    syncClientRef.current!.getSnapshot()
  );
  const lastSyncStatusRef = useRef<P2PSyncSnapshot['status']>('idle');
  const [pinned, setPinned] = useState(false);
  const [miniMode, setMiniMode] = useState(false);
  const desktopEffectiveZoomRef = useRef<number>(settings.desktopZoom ?? 1);
  const [displayedView, setDisplayedView] = useState<AppView>(activeView);
  const [viewTransition, setViewTransition] = useState<{
    id: number;
    from: AppView;
    direction: 'up' | 'down' | 'left' | 'right';
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const apprenticeLandingStageRef = useRef<HTMLDivElement | null>(null);
  const apprenticeLandingBodyRef = useRef<HTMLDivElement | null>(null);
  const isDesktop = isTauriRuntime();
  const isMobileViewport = viewportWidth < 768;
  const { lang, t } = useI18n();

  if (activeView !== displayedView) {
    setDisplayedView(activeView);
    if (initialized) {
      const direction = isMobileViewport
        ? MOBILE_VIEW_ORDER[activeView] >= MOBILE_VIEW_ORDER[displayedView]
          ? 'left'
          : 'right'
        : VIEW_ORDER[activeView] >= VIEW_ORDER[displayedView]
          ? 'up'
          : 'down';
      setViewTransition((prev) => ({
        id: (prev?.id ?? 0) + 1,
        from: displayedView,
        direction,
      }));
    }
  }

  useEffect(() => {
    if (!viewTransition) return;
    const timer = window.setTimeout(() => {
      setViewTransition(null);
    }, VIEW_SLIDE_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [viewTransition?.id]);

  useEffect(() => {
    return () => {
      if (chatHoverTimerRef.current !== null) {
        window.clearTimeout(chatHoverTimerRef.current);
      }
    };
  }, []);

  const openChatHistory = () => {
    if (chatHoverTimerRef.current !== null) {
      window.clearTimeout(chatHoverTimerRef.current);
      chatHoverTimerRef.current = null;
    }
    setChatHistoryOpen(true);
  };

  const scheduleCloseChatHistory = () => {
    if (chatDrawerLockRef.current) return;
    if (chatHoverTimerRef.current !== null) {
      window.clearTimeout(chatHoverTimerRef.current);
    }
    chatHoverTimerRef.current = window.setTimeout(() => {
      chatHoverTimerRef.current = null;
      setChatHistoryOpen(false);
    }, 170);
  };

  const closeChatHistoryNow = () => {
    if (chatHoverTimerRef.current !== null) {
      window.clearTimeout(chatHoverTimerRef.current);
      chatHoverTimerRef.current = null;
    }
    setChatActionMenu(null);
    setRenamingHomeConvId(null);
    setChatHistoryOpen(false);
  };

  useEffect(() => {
    setChatArchivePickerOpen(false);
    if (!chatActionMenu) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-chat-menu-trigger]')) return;
      if (chatActionMenuRef.current?.contains(target)) return;
      setChatActionMenu(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setChatActionMenu(null);
    };
    const handleScroll = (e: Event) => {
      if (chatActionMenuRef.current?.contains(e.target as Node)) return;
      setChatActionMenu(null);
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [chatActionMenu]);

  useEffect(() => {
    if (!sidebarOpen || activeView !== 'apprentice') {
      setSessionActionMenu(null);
    }
  }, [sidebarOpen, activeView]);

  useEffect(() => {
    if (!sessionActionMenu) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-session-menu-trigger]')) return;
      if (sessionActionMenuRef.current?.contains(target)) return;
      setSessionActionMenu(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSessionActionMenu(null);
    };
    const handleScroll = () => setSessionActionMenu(null);
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [sessionActionMenu]);

  useEffect(() => {
    if (activeView !== 'apprentice') {
      setRailArchiveMenu(null);
    }
  }, [activeView]);

  useEffect(() => {
    if (!railArchiveMenu) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-rail-archive-trigger]')) return;
      if (railArchiveMenuRef.current?.contains(target)) return;
      setRailArchiveMenu(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRailArchiveMenu(null);
    };
    const handleScroll = () => setRailArchiveMenu(null);
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [railArchiveMenu]);

  useEffect(() => {
    const prev = prevActiveViewRef.current;
    if (prev !== activeView) {
      if (poppingHistoryRef.current) {
        poppingHistoryRef.current = false;
      } else {
        const stack = viewHistoryRef.current;
        if (stack[stack.length - 1] !== prev) {
          stack.push(prev);
          if (stack.length > 20) stack.shift();
        }
      }
      prevActiveViewRef.current = activeView;
    }
    if (activeView !== 'today') {
      closeChatHistoryNow();
      setMobileDrawerOpen(false);
    }
    if (activeView !== 'apprentice' && isMobileViewport) {
      setSidebarOpen(false);
      setBrainPanelOpen(false);
    }
    if (isMobileViewport && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [activeView, isMobileViewport]);

  androidBackHandlerRef.current = () => {
    const backEvent = new CustomEvent('gf-android-back', { cancelable: true });
    if (!window.dispatchEvent(backEvent)) {
      return true;
    }
    if (quickSearchOpen) {
      setQuickSearchOpen(false);
      return true;
    }
    if (settingsOpen) {
      setSettingsOpen(false);
      return true;
    }
    if (newModalOpen) {
      setNewModalOpen(false);
      return true;
    }
    if (resetModalOpen) {
      setResetModalOpen(false);
      return true;
    }
    if (reviewCenterOpen) {
      setReviewCenterOpen(false);
      return true;
    }
    if (activeCaptureId) {
      openCaptureInspector(null);
      return true;
    }
    if (mobileDrawerOpen) {
      setMobileDrawerOpen(false);
      return true;
    }
    if (sessionActionMenu) {
      setSessionActionMenu(null);
      return true;
    }
    if (chatActionMenu) {
      setChatActionMenu(null);
      return true;
    }
    if (railArchiveMenu) {
      setRailArchiveMenu(null);
      return true;
    }
    if (sessionCourseMenuOpen) {
      setSessionCourseMenuOpen(false);
      return true;
    }
    if (activeView === 'apprentice' && sidebarOpen) {
      setSidebarOpen(false);
      return true;
    }
    if (activeView === 'apprentice' && isMobileViewport && brainPanelOpen) {
      setUserToggledBrain(true);
      setBrainPanelOpen(false);
      return true;
    }
    if (activeView === 'apprentice' && activeTab === 'exam') {
      setActiveTab('chat');
      return true;
    }
    while (viewHistoryRef.current.length > 0) {
      const prev = viewHistoryRef.current.pop()!;
      if (prev !== activeView) {
        poppingHistoryRef.current = true;
        setActiveView(prev);
        return true;
      }
    }
    if (activeView !== 'today') {
      poppingHistoryRef.current = true;
      if (activeView === 'reader') {
        setActiveView('courses');
      } else if (activeView === 'courses') {
        setActiveView(isMobileViewport ? 'hub' : 'today');
      } else {
        setActiveView('today');
      }
      return true;
    }
    const now = Date.now();
    if (now - lastBackPressAtRef.current < 2000) {
      return false;
    }
    lastBackPressAtRef.current = now;
    setImportStatus(t.androidBackExitHint);
    if (backExitToastTimerRef.current !== null) {
      window.clearTimeout(backExitToastTimerRef.current);
    }
    backExitToastTimerRef.current = window.setTimeout(() => {
      backExitToastTimerRef.current = null;
      setImportStatus((curr) => (curr === t.androidBackExitHint ? null : curr));
    }, 2000);
    return true;
  };

  useEffect(() => {
    const unsub = subscribeAndroidBackButton(() => androidBackHandlerRef.current());
    return () => {
      unsub();
      if (backExitToastTimerRef.current !== null) {
        window.clearTimeout(backExitToastTimerRef.current);
        backExitToastTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
    document.title = t.appTitle;
  }, [lang, t.appTitle]);

  useEffect(() => {
    const theme = settings.theme ?? 'light';
    const mql =
      typeof window !== 'undefined' && window.matchMedia
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;

    const applyTheme = () => {
      const isDark = theme === 'dark' || (theme === 'system' && Boolean(mql?.matches));
      document.documentElement.classList.toggle('dark', isDark);
      document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) {
        metaTheme.setAttribute('content', isDark ? '#171513' : '#faf6f2');
      }
      try {
        window.localStorage.setItem('gf_theme', theme);
      } catch {
        // ignore storage errors
      }
    };

    applyTheme();
    if (theme === 'system' && mql) {
      mql.addEventListener('change', applyTheme);
      return () => mql.removeEventListener('change', applyTheme);
    }
    return undefined;
  }, [settings.theme]);

  useEffect(() => {
    void init();
  }, [init]);

  useEffect(() => {
    if (!initialized || !isTauriRuntime()) return;
    void setDesktopZoom(settings.desktopZoomMode ?? 'auto', settings.desktopZoom ?? 1).then(
      (eff) => {
        desktopEffectiveZoomRef.current = eff;
      }
    );
  }, [initialized, settings.desktopZoomMode, settings.desktopZoom]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    return subscribeDesktopZoomChanged((eff) => {
      desktopEffectiveZoomRef.current = eff;
    });
  }, []);

  useEffect(() => {
    const unsubSync = subscribeCrossWindowSync(() => {
      void syncFromStorage();
    });
    const unsubMini = subscribeMiniWindowClosed(() => {
      setMiniMode(false);
    });
    const client = syncClientRef.current!;
    const unsubP2PStatus = client.subscribeStatus((snap) => {
      const prevStatus = lastSyncStatusRef.current;
      lastSyncStatusRef.current = snap.status;
      setSyncState(snap);
      // Auto-flush offline queue as soon as P2P / encrypted relay connects
      if (snap.status === 'connected' && prevStatus !== 'connected') {
        const queued = useAppStore.getState().syncOfflineQueue;
        if (queued.length > 0) {
          void flushOfflineQueue(queued, client).then((res) => {
            useAppStore.getState().setSyncOfflineQueue(res.remaining);
            if (res.sentIds.length > 0) {
              const isEn = useAppStore.getState().settings.language === 'en';
              setImportStatus(
                isEn
                  ? `Flushed ${res.sentIds.length} queued item(s)`
                  : `已续传 ${res.sentIds.length} 条离线记录`
              );
              setTimeout(() => setImportStatus(null), 3500);
            }
          });
        }
      }
    });
    const unsubP2PEnv = client.subscribeEnvelope((env: SyncEnvelope) => {
      void receiveSyncEnvelope(env).then((msg) => {
        setImportStatus(msg);
        setTimeout(() => setImportStatus(null), 3500);
        if (useAppStore.getState().syncConflicts.length > 0) {
          openSettings('sync');
        }
        // Complete two-way sync automatically when peer requests a reply snapshot
        if (env.kind === 'workspace_sync' && env.workspace?.requestReply) {
          const snap = client.getSnapshot();
          const localDev = detectLocalDevice(isTauriRuntime());
          const replyEnv: SyncEnvelope = {
            id: `env_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            kind: 'workspace_sync',
            sourceDevice: localDev.name,
            createdAt: Date.now(),
            workspace: buildWorkspaceSnapshot({
              requestReply: false,
              includeLargeMedia: snap.transportMode === 'p2p',
            }),
          };
          void client.sendEnvelope(replyEnv);
        }
      });
    });
    return () => {
      unsubSync();
      unsubMini();
      unsubP2PStatus();
      unsubP2PEnv();
    };
  }, [syncFromStorage, receiveSyncEnvelope, buildWorkspaceSnapshot]);

  useEffect(() => {
    return () => {
      void syncClientRef.current?.disconnect();
    };
  }, []);

  useEffect(() => {
    const handleWindowResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', handleWindowResize);
    return () => window.removeEventListener('resize', handleWindowResize);
  }, []);

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      if (isTauriRuntime()) {
        if (e.key === '=' || e.key === '+' || e.code === 'NumpadAdd') {
          e.preventDefault();
          const next = Math.min(1.75, Math.round((desktopEffectiveZoomRef.current + 0.05) * 20) / 20);
          desktopEffectiveZoomRef.current = next;
          void updateSettings({ desktopZoomMode: 'manual', desktopZoom: next });
          return;
        }
        if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') {
          e.preventDefault();
          const next = Math.max(0.8, Math.round((desktopEffectiveZoomRef.current - 0.05) * 20) / 20);
          desktopEffectiveZoomRef.current = next;
          void updateSettings({ desktopZoomMode: 'manual', desktopZoom: next });
          return;
        }
        if (!e.shiftKey && (e.key === '0' || e.code === 'Numpad0')) {
          e.preventDefault();
          desktopEffectiveZoomRef.current = 1;
          void updateSettings({ desktopZoomMode: 'manual', desktopZoom: 1 });
          return;
        }
      }
      const key = e.key.toLowerCase();
      if (key === 'k') {
        e.preventDefault();
        setQuickSearchOpen((v) => !v);
        return;
      }
      if (e.shiftKey) return;
      if (key === ',') {
        e.preventDefault();
        setSettingsOpen((v) => !v);
      } else if (key === '1') {
        e.preventDefault();
        setActiveView('today');
        closeChatHistoryNow();
      } else if (key === '2') {
        e.preventDefault();
        setActiveView('courses');
        closeChatHistoryNow();
      } else if (key === '3') {
        e.preventDefault();
        setActiveView('reader');
        closeChatHistoryNow();
      } else if (key === '4') {
        e.preventDefault();
        setActiveView('apprentice');
        closeChatHistoryNow();
      } else if (key === 'n') {
        e.preventDefault();
        if (activeView === 'apprentice') {
          setNewModalOpen(true);
        } else {
          startNewHomeConversation();
          closeChatHistoryNow();
        }
      } else if (key === 'b' && activeView === 'apprentice' && activeSessionId) {
        e.preventDefault();
        setUserToggledBrain(true);
        setBrainPanelOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [activeView, activeSessionId, setActiveView, startNewHomeConversation, updateSettings]);

  useEffect(() => {
    if (!sessionCourseMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        sessionCourseMenuRef.current &&
        !sessionCourseMenuRef.current.contains(e.target as Node)
      ) {
        setSessionCourseMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSessionCourseMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [sessionCourseMenuOpen]);

  // Track mobile soft keyboard height & freeze bottom dock Y anchor so dock stays visible behind keyboard
  useEffect(() => {
    const getViewportHeight = () =>
      Math.min(window.innerHeight, window.visualViewport?.height ?? window.innerHeight);
    let maxHeight = getViewportHeight();
    let lastWidth = window.innerWidth;
    let keyboardWasShrunk = false;

    const isTextControl = (el: Element | null): boolean => {
      if (!el) return false;
      const tag = el.tagName;
      if (tag === 'TEXTAREA') return true;
      if (tag === 'INPUT') {
        const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
        return !['button', 'submit', 'reset', 'checkbox', 'radio', 'file', 'range', 'color'].includes(type);
      }
      return (el as HTMLElement).isContentEditable === true;
    };

    const blurActiveTextControl = () => {
      if (isTextControl(document.activeElement)) {
        (document.activeElement as HTMLElement).blur();
      }
    };

    const onViewportResize = () => {
      if (window.scrollY !== 0) window.scrollTo(0, 0);
      const vv = window.visualViewport;
      // Fallback for OEM Android browsers that ignore interactive-widget=resizes-content
      if (vv && window.innerWidth < 768) {
        const visualDiff = window.innerHeight - vv.height;
        if (visualDiff > 110) {
          document.documentElement.style.height = `${Math.round(vv.height)}px`;
        } else if (document.documentElement.style.height) {
          document.documentElement.style.height = '';
        }
      } else if (document.documentElement.style.height) {
        document.documentElement.style.height = '';
      }

      const curHeight = getViewportHeight();
      if (Math.abs(window.innerWidth - lastWidth) > 20) {
        // Orientation changed: reset baseline height and dock anchor
        lastWidth = window.innerWidth;
        maxHeight = curHeight;
        keyboardWasShrunk = false;
        setMobileKeyboardOpen(false);
        setMobileDockAnchorY(curHeight);
        return;
      }

      if (curHeight > maxHeight) maxHeight = curHeight;
      const drop = maxHeight - curHeight;
      if (drop > 120) {
        keyboardWasShrunk = true;
        setMobileKeyboardOpen(true);
        // Keep mobileDockAnchorY frozen at pre-keyboard bottom so dock stays behind keyboard without lifting or hiding
      } else {
        setMobileDockAnchorY(curHeight);
        if (keyboardWasShrunk && drop < 100) {
          keyboardWasShrunk = false;
          setMobileKeyboardOpen(false);
          blurActiveTextControl();
        }
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !keyboardWasShrunk) {
        document.documentElement.style.height = '';
        setMobileKeyboardOpen(false);
        setMobileDockAnchorY(getViewportHeight());
        blurActiveTextControl();
      }
    };

    window.addEventListener('resize', onViewportResize);
    window.visualViewport?.addEventListener('resize', onViewportResize);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.documentElement.style.height = '';
      window.removeEventListener('resize', onViewportResize);
      window.visualViewport?.removeEventListener('resize', onViewportResize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  const maxBrainWidth = Math.max(
    MIN_BRAIN_WIDTH,
    Math.min(
      Math.floor(viewportWidth * 0.68),
      viewportWidth - 62 - (sidebarOpen ? 244 : 0) - MIN_CENTER_WIDTH
    )
  );
  const clampedBrainWidth = Math.min(maxBrainWidth, Math.max(MIN_BRAIN_WIDTH, brainWidth));

  const handleBrainResizeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = clampedBrainWidth;
    let latestWidth = startWidth;

    setIsResizingBrain(true);
    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onPointerMove = (moveEvent: PointerEvent) => {
      const delta = startX - moveEvent.clientX;
      const limit = Math.max(
        MIN_BRAIN_WIDTH,
        Math.min(
          Math.floor(window.innerWidth * 0.68),
          window.innerWidth - 62 - (sidebarOpen ? 244 : 0) - MIN_CENTER_WIDTH
        )
      );
      latestWidth = Math.round(Math.min(limit, Math.max(MIN_BRAIN_WIDTH, startWidth + delta)));
      setBrainWidth(latestWidth);
    };

    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
      setIsResizingBrain(false);
      setBrainResizeTick((tick) => tick + 1);
      try {
        window.localStorage.setItem(BRAIN_WIDTH_STORAGE_KEY, String(latestWidth));
      } catch {
        // ignore storage errors
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  };

  const handleBrainResizeReset = () => {
    setBrainWidth(DEFAULT_BRAIN_WIDTH);
    setBrainResizeTick((tick) => tick + 1);
    try {
      window.localStorage.setItem(BRAIN_WIDTH_STORAGE_KEY, String(DEFAULT_BRAIN_WIDTH));
    } catch {
      // ignore storage errors
    }
  };

  const activeCapture = activeCaptureId
    ? captures.find((c) => c.id === activeCaptureId) ?? null
    : null;
  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? sessions[0] ?? null;

  useMobileComposerLift({
    stageRef: apprenticeLandingStageRef,
    targetRef: apprenticeLandingBodyRef,
    paddingRef: apprenticeLandingStageRef,
    enabled: activeView === 'apprentice' && !activeSession,
  });
  const activeSessionDocuments = activeSession
    ? documents.filter((d) => d.sessionId === activeSession.id)
    : [];
  const activePreset = activeSession?.presetId
    ? PRESET_SCENARIOS.find((p) => p.id === activeSession.presetId) ?? null
    : null;

  const hasBrainContent = Boolean(
    activeSession &&
      (activeSession.brain.concepts.length > 0 || activeSession.brain.rules.length > 0)
  );

  const isFreeTalkActive = (activeSession?.brain.sessionMode ?? activeSession?.mode) === 'freetalk';
  const dueReviewCount = useMemo(() => {
    const dismissedSet = new Set(dismissedReviewIds);
    return reviewCards.filter((c) => isCardDue(c) && !dismissedSet.has(c.id)).length;
  }, [reviewCards, dismissedReviewIds]);

  const pinnedHomeConversations = useMemo(
    () => homeConversations.filter((c) => Boolean(c.pinned)),
    [homeConversations]
  );
  const regularHomeConversations = useMemo(
    () => homeConversations.filter((c) => !c.pinned),
    [homeConversations]
  );

  const renderDesktopChatRow = (conv: HomeConversation) => {
    const active = conv.id === activeHomeConversationId && activeView === 'today';
    const isConvStreaming = Boolean(routingHomeByConv[conv.id]);
    const isRenaming = renamingHomeConvId === conv.id;
    const menuOpen = chatActionMenu?.convId === conv.id;
    return (
      <div
        key={conv.id}
        onClick={() => {
          if (isRenaming) return;
          selectHomeConversation(conv.id);
          closeChatHistoryNow();
        }}
        className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
          active
            ? 'bg-white text-[#1c1917] copilot-card-shadow'
            : 'text-[#57534e] hover:bg-[#efeae4] hover:text-[#1c1917]'
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {isRenaming ? (
            <input
              type="text"
              autoFocus
              value={renamingHomeConvTitle}
              onClick={(e) => e.stopPropagation()}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setRenamingHomeConvTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  const next = renamingHomeConvTitle.trim();
                  setRenamingHomeConvId(null);
                  if (next && next !== conv.title) void renameHomeConversation(conv.id, next);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  cancelHomeRenameRef.current = true;
                  setRenamingHomeConvId(null);
                }
              }}
              onBlur={() => {
                if (cancelHomeRenameRef.current) {
                  cancelHomeRenameRef.current = false;
                  return;
                }
                const next = renamingHomeConvTitle.trim();
                setRenamingHomeConvId(null);
                if (next && next !== conv.title) void renameHomeConversation(conv.id, next);
              }}
              className="w-full rounded-md border border-[#1c1917] bg-[#faf6f2] px-1.5 py-0.5 text-xs font-medium text-[#1c1917] focus:outline-none"
            />
          ) : (
            <>
              {isConvStreaming && (
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-teal-600 animate-pulse" />
              )}
              {conv.pinned && <Pin className="h-2.5 w-2.5 shrink-0 text-amber-600" />}
              <span className="min-w-0 flex-1 truncate text-xs font-medium">{conv.title}</span>
            </>
          )}
        </div>
        {!isRenaming && (
          <button
            type="button"
            data-chat-menu-trigger={conv.id}
            onClick={(e) => {
              e.stopPropagation();
              if (chatActionMenu?.convId === conv.id) {
                setChatActionMenu(null);
                return;
              }
              const rect = e.currentTarget.getBoundingClientRect();
              const menuWidth = 168;
              const menuHeight = 220;
              const left = Math.max(
                70,
                Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12)
              );
              const top =
                rect.bottom + menuHeight + 8 > window.innerHeight
                  ? Math.max(12, rect.top - menuHeight - 4)
                  : rect.bottom + 4;
              setChatActionMenu({ convId: conv.id, top, left });
            }}
            title={t.homeChatMoreActions}
            aria-label={t.homeChatMoreActions}
            className={`shrink-0 rounded p-1 transition-all duration-150 cursor-pointer ${
              menuOpen
                ? 'bg-[#e8e1da] text-[#1c1917] opacity-100'
                : 'text-[#9b938b] opacity-0 group-hover:opacity-100 hover:bg-[#e8e1da] hover:text-[#1c1917]'
            }`}
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    );
  };

  const currentHandoff = useMemo<HandoffStatePayload>(() => {
    const handoffView: HandoffStatePayload['activeView'] =
      activeView === 'hub' ? 'today' : activeView;
    const activeCourse = courses.find((c) => c.id === activeCourseId);
    const activeDoc = documents.find((d) => d.id === activeDocumentId);
    return {
      activeView: handoffView,
      courseId: activeCourseId,
      courseName: activeCourse?.name,
      documentId: activeDocumentId,
      documentName: activeDoc?.fileName,
      location: readerTargetLocation,
      sessionId: activeSession?.id ?? null,
      sessionTitle: activeSession?.title,
      updatedAt: Date.now(),
    };
  }, [
    activeView,
    activeCourseId,
    activeDocumentId,
    readerTargetLocation,
    courses,
    documents,
    activeSession,
  ]);

  // Auto-open Brain Inspector smoothly on wide screens when in Apprentice structured mode
  useEffect(() => {
    if (
      !isMobileViewport &&
      activeView === 'apprentice' &&
      !userToggledBrain &&
      hasBrainContent &&
      !isFreeTalkActive
    ) {
      setBrainPanelOpen(true);
    }
  }, [hasBrainContent, userToggledBrain, isFreeTalkActive, activeView, isMobileViewport]);

  const toggleBrainPanel = () => {
    setUserToggledBrain(true);
    setBrainPanelOpen((v) => !v);
  };

  const handleTogglePin = async () => {
    const next = !pinned;
    try {
      await setDesktopAlwaysOnTop(next);
      setPinned(next);
    } catch {
      // ignore outside desktop runtime
    }
  };

  const handleToggleMiniMode = async () => {
    try {
      const opened = await toggleDesktopMiniWindow(activeSession?.id);
      setMiniMode(opened);
    } catch (err) {
      setImportStatus(t.miniToggleFailedToast(err instanceof Error ? err.message : String(err)));
      setTimeout(() => setImportStatus(null), 4000);
    }
  };

  const handleExport = () => {
    const json = exportActiveSessionJson();
    if (!json || !activeSession) return;
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gefera-student-${activeSession.brain.apprenticeName}-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setImportStatus(t.exportedToast);
    setTimeout(() => setImportStatus(null), 2600);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const imported = await importSessionJson(text);
      setImportStatus(t.importedToast(imported.title));
      setTimeout(() => setImportStatus(null), 3500);
    } catch (err) {
      setImportStatus(t.importFailedToast(err instanceof Error ? err.message : 'Invalid JSON'));
      setTimeout(() => setImportStatus(null), 4500);
    }
  };

  if (!initialized) {
    return (
      <div className="flex h-full items-center justify-center bg-[#faf6f2]">
        <GeFeraWordmark size="md" />
      </div>
    );
  }

  const knowledgeStage = activeSession ? getKnowledgeStage(activeSession.brain) : 'blank';
  const apprenticeMounted =
    displayedView === 'apprentice' || viewTransition?.from === 'apprentice';
  const effectiveBrainOpen = Boolean(apprenticeMounted && activeSession && brainPanelOpen);
  const isSlidingViews = Boolean(viewTransition && viewTransition.from !== displayedView);
  const stageViews: AppView[] =
    isSlidingViews && viewTransition ? [viewTransition.from, displayedView] : [displayedView];

  const primaryNavItems: Array<{
    id: AppView;
    label: string;
    icon: typeof MessageCircle;
    badge?: number | boolean;
  }> = [
    {
      id: 'today',
      label: t.navChat,
      icon: MessageCircle,
      badge: dueReviewCount > 0 ? dueReviewCount : false,
    },
    { id: 'courses', label: t.navCourses, icon: FolderKanban },
    { id: 'reader', label: t.navReader, icon: BookOpen },
    {
      id: 'apprentice',
      label: t.navApprentice,
      icon: Brain,
      badge: activeBlamedRuleIds.length > 0,
    },
  ];

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#faf6f2] text-[#1c1917] md:flex-row">
      {/* Hidden JSON import input shared across views */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleImportFile}
        className="hidden"
      />

      {/* Mobile Minimal Floating Top Bar (< md) */}
      <header className="pt-safe z-20 flex shrink-0 items-center justify-between px-4 pb-1.5 md:hidden">
        {/* Top-left slot: Home chat history ONLY on 'today', Apprentice topics history ONLY on 'apprentice' */}
        <div className="flex min-w-[40px] items-center">
          {activeView === 'today' && (
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label={t.homeChatsTitle}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-[#e7e0d9] bg-white/95 text-[#1c1917] copilot-card-shadow transition-transform active:scale-95 cursor-pointer"
            >
              <span className="flex flex-col items-start gap-[5px]">
                <span className="block h-[2px] w-4 rounded-full bg-current" />
                <span className="block h-[2px] w-2.5 rounded-full bg-current" />
              </span>
            </button>
          )}
          {activeView === 'apprentice' && (
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label={t.railTopics}
              title={t.railTopics}
              className={`flex h-10 w-10 items-center justify-center rounded-full border copilot-card-shadow transition-transform active:scale-95 cursor-pointer ${
                sidebarOpen
                  ? 'border-[#1c1917] bg-[#1c1917] text-white'
                  : 'border-[#e7e0d9] bg-white/95 text-[#1c1917]'
              }`}
            >
              <span className="flex flex-col items-start gap-[5px]">
                <span className="block h-[2px] w-4 rounded-full bg-current" />
                <span className="block h-[2px] w-2.5 rounded-full bg-current" />
              </span>
            </button>
          )}
        </div>

        {(activeView === 'courses' || activeView === 'reader') && (
          <span className="text-sm font-semibold text-[#1c1917]">
            {activeView === 'courses' ? t.navCourses : t.navReader}
          </span>
        )}

        <div className="flex min-w-[40px] items-center justify-end gap-2">
          {activeView === 'today' && (
            <button
              type="button"
              onClick={() => {
                startNewHomeConversation();
                closeChatHistoryNow();
              }}
              aria-label={t.homeNewChat}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-[#e7e0d9] bg-white/95 text-[#1c1917] copilot-card-shadow transition-transform active:scale-95 cursor-pointer"
            >
              <SquarePen className="h-[18px] w-[18px]" strokeWidth={1.8} />
            </button>
          )}
          {activeView === 'hub' && (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label={t.settingsTitle}
              className="relative flex h-10 w-10 items-center justify-center rounded-full border border-[#e7e0d9] bg-white/95 text-[#1c1917] copilot-card-shadow transition-transform active:scale-95 cursor-pointer"
            >
              <Settings className="h-[18px] w-[18px]" strokeWidth={1.8} />
              <span
                className={`absolute right-1.5 top-1.5 h-2 w-2 rounded-full ring-2 ring-white ${
                  syncConflicts.length > 0
                    ? 'bg-amber-500 animate-pulse'
                    : settings.mode === 'demo'
                      ? 'bg-amber-500'
                      : 'bg-emerald-600'
                }`}
              />
            </button>
          )}
          {activeView === 'apprentice' && activeSession && (
            <button
              type="button"
              onClick={toggleBrainPanel}
              className={`flex h-10 w-10 items-center justify-center rounded-full border copilot-card-shadow transition-transform active:scale-95 cursor-pointer ${
                effectiveBrainOpen
                  ? 'border-[#1c1917] bg-[#1c1917] text-white'
                  : 'border-[#e7e0d9] bg-white/95 text-[#44403c]'
              }`}
              title={t.railBrain}
            >
              <Network className="h-[17px] w-[17px]" />
            </button>
          )}
        </div>
      </header>

      {/* Desktop / Tablet Slim Left Navigation Rail (>= md) */}
      <aside className="gf-rail-scroll z-40 hidden h-full w-[62px] shrink-0 flex-col overflow-y-auto overflow-x-hidden border-r border-[#e7e0d9] bg-[#f3eeea] py-3 md:flex">
        <div className="flex min-h-full w-full flex-col items-center justify-between gap-2">
        <div className="flex w-full shrink-0 flex-col items-center gap-1.5">
          {/* ge-fēra Monogram Brand Seal */}
          <button
            type="button"
            onClick={() => {
              startNewHomeConversation();
              closeChatHistoryNow();
            }}
            title="ge-fēra"
            className="mb-2 flex items-center justify-center rounded-xl transition-transform duration-200 hover:scale-105 active:scale-95 cursor-pointer"
          >
            <GeFeraMonogram size={34} />
          </button>

          {/* 4 Primary Views */}
          {primaryNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            const isChatNav = item.id === 'today';
            return (
              <div
                key={item.id}
                onMouseEnter={
                  isChatNav && activeView === 'today' ? openChatHistory : closeChatHistoryNow
                }
                onMouseLeave={
                  isChatNav && activeView === 'today' ? scheduleCloseChatHistory : undefined
                }
                className="flex w-full justify-center"
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveView(item.id);
                    if (!isChatNav) closeChatHistoryNow();
                  }}
                  title={`${item.label} (Ctrl+${VIEW_ORDER[item.id] + 1})`}
                  className={`relative flex w-11 flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 transition-all duration-200 active:scale-95 cursor-pointer ${
                    active
                      ? 'bg-[#1c1917] text-white copilot-card-shadow'
                      : 'text-[#57534e] hover:bg-[#e8e1da] hover:text-[#1c1917]'
                  }`}
                >
                  <Icon
                    className={`h-[17px] w-[17px] ${
                      item.id === 'apprentice' && active ? 'text-amber-300' : ''
                    }`}
                    strokeWidth={1.8}
                  />
                  <span className="text-[9.5px] font-medium leading-none">{item.label}</span>
                  {item.badge && (
                    <span
                      className={`absolute right-1.5 top-1 h-2 w-2 rounded-full ${
                        item.id === 'apprentice' ? 'bg-rose-500 animate-pulse' : 'bg-amber-500'
                      }`}
                    />
                  )}
                </button>
              </div>
            );
          })}

          {/* Contextual Electronic Apprentice Tools (shown only inside Apprentice mode) */}
          {activeView === 'apprentice' && (
            <>
              <div className="my-1.5 h-px w-6 bg-[#ded7cf]" />

              <button
                type="button"
                onClick={() => setSidebarOpen((v) => !v)}
                title={t.railTopics}
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition-all duration-200 active:scale-95 cursor-pointer ${
                  sidebarOpen
                    ? 'bg-white text-[#1c1917] copilot-card-shadow'
                    : 'text-[#57534e] hover:bg-[#e8e1da] hover:text-[#1c1917]'
                }`}
              >
                <PanelLeft className="h-[17px] w-[17px]" strokeWidth={1.75} />
              </button>

              <button
                type="button"
                onClick={() => setNewModalOpen(true)}
                title={t.railNewTopic}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[#57534e] transition-all duration-200 hover:bg-[#e8e1da] hover:text-[#1c1917] active:scale-95 cursor-pointer"
              >
                <SquarePen className="h-[17px] w-[17px]" strokeWidth={1.75} />
              </button>

              <button
                type="button"
                disabled={!activeSession}
                onClick={() => setActiveTab('chat')}
                title={t.railChat}
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition-all duration-200 active:scale-95 disabled:opacity-35 cursor-pointer ${
                  activeSession && activeTab === 'chat'
                    ? 'bg-white text-[#1c1917] copilot-card-shadow'
                    : 'text-[#57534e] hover:bg-[#e8e1da] hover:text-[#1c1917]'
                }`}
              >
                <MessageSquare className="h-[17px] w-[17px]" strokeWidth={1.75} />
              </button>

              <button
                type="button"
                disabled={!activeSession}
                onClick={() => setActiveTab('exam')}
                title={t.railExam}
                className={`relative flex h-9 w-9 items-center justify-center rounded-xl transition-all duration-200 active:scale-95 disabled:opacity-35 cursor-pointer ${
                  activeSession && activeTab === 'exam'
                    ? 'bg-white text-[#1c1917] copilot-card-shadow'
                    : 'text-[#57534e] hover:bg-[#e8e1da] hover:text-[#1c1917]'
                }`}
              >
                <ClipboardCheck className="h-[17px] w-[17px]" strokeWidth={1.75} />
                {activeSession && activeBlamedRuleIds.length > 0 && (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-600 animate-pulse" />
                )}
              </button>

              <button
                type="button"
                disabled={!activeSession}
                onClick={toggleBrainPanel}
                title={`${t.railBrain} (Ctrl+B)`}
                className={`relative flex h-9 w-9 items-center justify-center rounded-xl transition-all duration-200 active:scale-95 disabled:opacity-35 cursor-pointer ${
                  effectiveBrainOpen
                    ? 'bg-white text-[#1c1917] copilot-card-shadow'
                    : 'text-[#57534e] hover:bg-[#e8e1da] hover:text-[#1c1917]'
                }`}
              >
                <Network className="h-[17px] w-[17px]" strokeWidth={1.75} />
                {hasBrainContent && !effectiveBrainOpen && (
                  <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#1c1917]" />
                )}
              </button>

              <button
                type="button"
                data-rail-archive-trigger="true"
                onClick={(e) => {
                  if (railArchiveMenu) {
                    setRailArchiveMenu(null);
                    return;
                  }
                  const rect = e.currentTarget.getBoundingClientRect();
                  const menuHeight = 136;
                  const top = Math.max(
                    12,
                    Math.min(rect.top, window.innerHeight - menuHeight - 12)
                  );
                  const left = rect.right + 8;
                  setRailArchiveMenu({ top, left });
                }}
                title={t.railArchiveMenu}
                aria-label={t.railArchiveMenu}
                aria-expanded={Boolean(railArchiveMenu)}
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition-all duration-200 active:scale-95 cursor-pointer ${
                  railArchiveMenu
                    ? 'bg-white text-[#1c1917] copilot-card-shadow'
                    : 'text-[#6e6760] hover:bg-[#e8e1da] hover:text-[#1c1917]'
                }`}
              >
                <MoreHorizontal className="h-[17px] w-[17px]" strokeWidth={1.75} />
              </button>
            </>
          )}
        </div>

        {/* Bottom desktop controls + Search + Studio + Sync + settings */}
        <div className="flex shrink-0 flex-col items-center gap-1.5">
          <button
            type="button"
            onClick={() => setQuickSearchOpen(true)}
            title={`${t.quickSearchTitle} (Ctrl+K)`}
            aria-label={t.quickSearchTitle}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-[#6e6760] transition-all duration-200 hover:bg-[#e8e1da] hover:text-[#1c1917] active:scale-95 cursor-pointer"
          >
            <Search className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={() => setReviewCenterOpen(true)}
            title={t.reviewCenterTitle}
            aria-label={t.reviewCenterTitle}
            className="relative flex h-9 w-9 items-center justify-center rounded-xl text-[#6e6760] transition-all duration-200 hover:bg-[#e8e1da] hover:text-[#1c1917] active:scale-95 cursor-pointer"
          >
            <Layers className="h-[17px] w-[17px]" strokeWidth={1.75} />
            {dueReviewCount > 0 && (
              <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-amber-500" />
            )}
          </button>

          <div className="my-0.5 h-px w-6 bg-[#ded7cf]" />

          {isDesktop && (
            <>
              <button
                type="button"
                onClick={() => void handleTogglePin()}
                title={pinned ? t.railUnpin : t.railPin}
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition-all duration-200 active:scale-95 cursor-pointer ${
                  pinned
                    ? 'bg-[#1c1917] text-white'
                    : 'text-[#6e6760] hover:bg-[#e8e1da] hover:text-[#1c1917]'
                }`}
              >
                <Pin className="h-[17px] w-[17px]" strokeWidth={1.75} />
              </button>

              <button
                type="button"
                onClick={() => void handleToggleMiniMode()}
                title={`${miniMode ? t.railMiniClose : t.railMiniOpen} (Alt+Shift+G)`}
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition-all duration-200 active:scale-95 cursor-pointer ${
                  miniMode
                    ? 'bg-[#1c1917] text-white'
                    : 'text-[#6e6760] hover:bg-[#e8e1da] hover:text-[#1c1917]'
                }`}
              >
                {miniMode ? (
                  <Maximize2 className="h-[16px] w-[16px]" strokeWidth={1.75} />
                ) : (
                  <Minimize2 className="h-[16px] w-[16px]" strokeWidth={1.75} />
                )}
              </button>

              <div className="my-1 h-px w-6 bg-[#ded7cf]" />
            </>
          )}

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            title={`${t.railSettings(
              settings.mode === 'demo'
                ? t.demoModeShort
                : settings.model || t.configuredModelFallback
            )} (Ctrl+,)`}
            className="relative flex h-8 w-8 items-center justify-center rounded-full bg-[#1c1917] text-white transition-all duration-200 hover:bg-[#332e2b] active:scale-95 cursor-pointer"
          >
            <Settings className="h-4 w-4" />
            <span
              className={`absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[#f3eeea] transition-colors duration-300 ${
                syncConflicts.length > 0
                  ? 'bg-amber-500 animate-pulse'
                  : settings.mode === 'demo'
                    ? 'bg-amber-500'
                    : 'bg-emerald-600'
              }`}
            />
          </button>
        </div>
        </div>
      </aside>

      {/* XiaoWu Rail Archive & Brain Menu (outside overflow-clipped aside) */}
      {railArchiveMenu && activeView === 'apprentice' && (
        <div
          ref={railArchiveMenuRef}
          style={{ top: railArchiveMenu.top, left: railArchiveMenu.left }}
          className="animate-ea-fade-in fixed z-[50] hidden min-w-[184px] overflow-hidden rounded-xl border border-[#e7e0d9] bg-white py-1 shadow-xl md:block"
        >
          <button
            type="button"
            disabled={!activeSession}
            onClick={() => {
              setRailArchiveMenu(null);
              handleExport();
            }}
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[#1c1917] transition-colors hover:bg-[#f5f0eb] disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-[#57534e]" />
            <span>{t.railExport}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setRailArchiveMenu(null);
              fileInputRef.current?.click();
            }}
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[#1c1917] transition-colors hover:bg-[#f5f0eb] cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5 text-[#57534e]" />
            <span>{t.railImport}</span>
          </button>
          <div className="my-1 h-px bg-[#efeae4]" />
          <button
            type="button"
            disabled={sessions.length === 0}
            onClick={() => {
              setRailArchiveMenu(null);
              setResetModalOpen(true);
            }}
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-40 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{t.railReset}</span>
          </button>
        </div>
      )}

      {/* Desktop Hover-Expandable Chat History Drawer (Only active in Chat view >= md) */}
      <aside
        aria-hidden={!(chatHistoryOpen && activeView === 'today')}
        onMouseEnter={
          !isMobileViewport && activeView === 'today' ? openChatHistory : undefined
        }
        onMouseLeave={
          !isMobileViewport && activeView === 'today' ? scheduleCloseChatHistory : undefined
        }
        className={`fixed inset-y-0 left-[62px] z-[35] hidden w-[256px] flex-col border-r border-[#e7e0d9] bg-[#f7f3ee]/98 backdrop-blur-md shadow-[10px_0_28px_-10px_rgba(28,25,23,0.14)] transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] md:flex ${
          chatHistoryOpen && activeView === 'today'
            ? 'translate-x-0 opacity-100'
            : 'pointer-events-none -translate-x-3 opacity-0'
        }`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[#e7e0d9] px-4 py-3.5">
          <span className="text-xs font-semibold text-[#1c1917]">{t.homeChatsTitle}</span>
          <button
            type="button"
            onClick={() => {
              startNewHomeConversation();
              closeChatHistoryNow();
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-[#1c1917] px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-[#332e2b] cursor-pointer"
          >
            <SquarePen className="h-3 w-3" />
            {t.homeNewChat}
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
          {homeConversations.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-[#9b938b]">
              {t.homeChatsEmpty}
            </div>
          ) : pinnedHomeConversations.length > 0 ? (
            <div className="space-y-3">
              <div className="space-y-1">
                <div className="px-3 pt-1 pb-0.5 text-[10.5px] font-semibold text-[#9b938b]">
                  {t.mobilePinnedTitle}
                </div>
                {pinnedHomeConversations.map(renderDesktopChatRow)}
              </div>
              {regularHomeConversations.length > 0 && (
                <div className="space-y-1">
                  <div className="px-3 pt-1 pb-0.5 text-[10.5px] font-semibold text-[#9b938b]">
                    {t.homeChatsTitle}
                  </div>
                  {regularHomeConversations.map(renderDesktopChatRow)}
                </div>
              )}
            </div>
          ) : (
            regularHomeConversations.map(renderDesktopChatRow)
          )}
        </div>
      </aside>

      {/* Desktop Chat History Floating Secondary Menu (outside transformed aside) */}
      {(() => {
        if (!chatActionMenu || !chatHistoryOpen || activeView !== 'today') return null;
        const menuConv = homeConversations.find((c) => c.id === chatActionMenu.convId);
        if (!menuConv) return null;
        return (
          <div
            ref={chatActionMenuRef}
            onMouseEnter={openChatHistory}
            onMouseLeave={scheduleCloseChatHistory}
            style={{ top: chatActionMenu.top, left: chatActionMenu.left }}
            className="animate-ea-fade-in fixed z-[45] hidden w-[168px] overflow-hidden rounded-xl border border-[#e7e0d9] bg-white py-1 shadow-xl md:block"
          >
            <button
              type="button"
              onClick={() => {
                void togglePinHomeConversation(menuConv.id);
                setChatActionMenu(null);
              }}
              className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[#1c1917] transition-colors hover:bg-[#f5f0eb] cursor-pointer"
            >
              <Pin className="h-3.5 w-3.5 text-[#57534e]" />
              <span>{menuConv.pinned ? t.mobileUnpinChat : t.mobilePinChat}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                cancelHomeRenameRef.current = false;
                setRenamingHomeConvId(menuConv.id);
                setRenamingHomeConvTitle(menuConv.title);
                setChatActionMenu(null);
                openChatHistory();
              }}
              className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[#1c1917] transition-colors hover:bg-[#f5f0eb] cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5 text-[#57534e]" />
              <span>{t.mobileRenameChat}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const md = exportConversationToMarkdown(menuConv, lang);
                const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                const safeName = (menuConv.title || 'conversation').replace(/[\\/:*?"<>|]/g, '_');
                a.href = url;
                a.download = `${safeName}.md`;
                a.click();
                window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                setChatActionMenu(null);
              }}
              className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[#1c1917] transition-colors hover:bg-[#f5f0eb] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-[#57534e]" />
              <span>{t.homeExportMd}</span>
            </button>
            {courses.length > 0 && (
              <div>
                <button
                  type="button"
                  onClick={() => {
                    if (courses.length === 1) {
                      const target = courses[0];
                      const md = exportConversationToMarkdown(menuConv, lang);
                      void addQuickNoteCapture({
                        courseId: target.id,
                        title: menuConv.title,
                        extractedMarkdown: md,
                      });
                      setImportStatus(t.homeArchivedToast(target.name));
                      window.setTimeout(() => setImportStatus(null), 2600);
                      setChatActionMenu(null);
                    } else {
                      setChatArchivePickerOpen((v) => !v);
                    }
                  }}
                  className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[#1c1917] transition-colors hover:bg-[#f5f0eb] cursor-pointer"
                >
                  <BookmarkPlus className="h-3.5 w-3.5 text-[#57534e]" />
                  <span className="truncate">{t.homeArchiveCourse}</span>
                </button>
                {chatArchivePickerOpen && courses.length > 1 && (
                  <div className="max-h-36 overflow-y-auto border-t border-[#efeae4] bg-[#fcfaf7] py-1">
                    {courses.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          const md = exportConversationToMarkdown(menuConv, lang);
                          void addQuickNoteCapture({
                            courseId: c.id,
                            title: menuConv.title,
                            extractedMarkdown: md,
                          });
                          setImportStatus(t.homeArchivedToast(c.name));
                          window.setTimeout(() => setImportStatus(null), 2600);
                          setChatArchivePickerOpen(false);
                          setChatActionMenu(null);
                        }}
                        className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11px] font-medium text-[#44403c] transition-colors hover:bg-[#f5f0eb] cursor-pointer"
                      >
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: c.accentColor }}
                        />
                        <span className="truncate">{c.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            <div className="my-1 h-px bg-[#efeae4]" />
            <button
              type="button"
              onClick={() => {
                void deleteHomeConversation(menuConv.id);
                setChatActionMenu(null);
              }}
              className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t.homeDeleteChat}</span>
            </button>
          </div>
        );
      })()}

      {/* XiaoWu Topics Floating Secondary Menu (outside transformed aside & stageViews) */}
      {(() => {
        if (!sessionActionMenu || !sidebarOpen || activeView !== 'apprentice') return null;
        const menuSession = sessions.find((s) => s.id === sessionActionMenu.sessionId);
        if (!menuSession) return null;
        return (
          <div
            ref={sessionActionMenuRef}
            style={{ top: sessionActionMenu.top, left: sessionActionMenu.left }}
            className="animate-ea-fade-in fixed z-[60] w-[148px] overflow-hidden rounded-xl border border-[#e7e0d9] bg-white py-1 shadow-xl"
          >
            <button
              type="button"
              onClick={() => {
                void togglePinSession(menuSession.id);
                setSessionActionMenu(null);
              }}
              className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[#1c1917] transition-colors hover:bg-[#f5f0eb] cursor-pointer"
            >
              <Pin className="h-3.5 w-3.5 text-[#57534e]" />
              <span>{menuSession.pinned ? t.sessionUnpin : t.sessionPin}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                cancelSessionRenameRef.current = false;
                setRenamingSessionId(menuSession.id);
                setRenamingSessionTitle(menuSession.title);
                setSessionActionMenu(null);
              }}
              className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[#1c1917] transition-colors hover:bg-[#f5f0eb] cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5 text-[#57534e]" />
              <span>{t.sessionRename}</span>
            </button>
            <div className="my-1 h-px bg-[#efeae4]" />
            <button
              type="button"
              onClick={() => {
                void deleteSession(menuSession.id);
                setSessionActionMenu(null);
              }}
              className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t.deleteTopic}</span>
            </button>
          </div>
        );
      })()}

      {/* Main Content Stage */}
      <div className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
        {/* Global quiet status toasts */}
        <div className="pointer-events-none fixed left-1/2 top-3 z-40 flex -translate-x-1/2 flex-col items-center gap-1.5">
          {errorBanner && (
            <div className="pointer-events-auto animate-ea-fade-up flex items-center gap-2 rounded-xl border border-rose-200 bg-white px-4 py-2 text-xs text-rose-800 copilot-card-shadow">
              <span>{errorBanner}</span>
              <button
                type="button"
                onClick={clearError}
                className="rounded p-0.5 text-rose-500 hover:bg-rose-50 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {importStatus && (
            <div className="pointer-events-auto animate-ea-fade-up rounded-xl border border-[#e7e0d9] bg-white px-4 py-2 text-xs font-medium text-[#1c1917] copilot-card-shadow">
              {importStatus}
            </div>
          )}
        </div>

        {/* Directional Slide Stage (Vertical on PC rail, Horizontal on Mobile bottom dock) */}
        {stageViews.map((view) => {
          const isExiting = Boolean(isSlidingViews && viewTransition?.from === view);
          const isEntering = Boolean(isSlidingViews && view === displayedView);
          const dir = viewTransition?.direction;
          const slideClass = isExiting
            ? dir === 'up'
              ? 'pointer-events-none absolute inset-0 z-10 animate-gf-slide-out-up'
              : dir === 'down'
                ? 'pointer-events-none absolute inset-0 z-10 animate-gf-slide-out-down'
                : dir === 'left'
                  ? 'pointer-events-none absolute inset-0 z-10 animate-gf-slide-out-left'
                  : 'pointer-events-none absolute inset-0 z-10 animate-gf-slide-out-right'
            : isEntering
              ? dir === 'up'
                ? 'absolute inset-0 z-20 animate-gf-slide-in-up'
                : dir === 'down'
                  ? 'absolute inset-0 z-20 animate-gf-slide-in-down'
                  : dir === 'left'
                    ? 'absolute inset-0 z-20 animate-gf-slide-in-left'
                    : 'absolute inset-0 z-20 animate-gf-slide-in-right'
              : 'flex-1';

          return (
            <div
              key={view}
              aria-hidden={isExiting}
              className={`flex min-h-0 min-w-0 overflow-hidden bg-[#faf6f2] ${slideClass}`}
            >
              {/* VIEW 1: Serene AI Command & Router Home */}
              {view === 'today' && (
                <HomeChat
                  messages={homeMessages}
                  courses={courses}
                  documents={documents}
                  activeConversationTitle={
                    homeConversations.find((c) => c.id === activeHomeConversationId)?.title
                  }
                  reviewCards={reviewCards}
                  dismissedReviewIds={dismissedReviewIds}
                  isRouting={Boolean(
                    activeHomeConversationId && routingHomeByConv[activeHomeConversationId]
                  )}
                  routingStage={
                    activeHomeConversationId
                      ? homeRoutingStageByConv[activeHomeConversationId]
                      : undefined
                  }
                  streamingReply={
                    activeHomeConversationId
                      ? streamingHomeReplyByConv[activeHomeConversationId] ?? ''
                      : ''
                  }
                  apiProfiles={settings.apiProfiles}
                  activeApiProfileId={settings.activeApiProfileId}
                  isLiveMode={settings.mode === 'live'}
                  onSwitchApiProfile={switchApiProfile}
                  onSend={sendHomeMessage}
                  onStop={() => stopHomeMessage()}
                  onRegenerate={(opts) => regenerateHomeMessage(undefined, opts)}
                  onEditResend={editAndResendHomeMessage}
                  onSaveMessageAsNote={async ({ courseId, title, content }) => {
                    await addQuickNoteCapture({
                      courseId,
                      title,
                      extractedMarkdown: content,
                    });
                  }}
                  onSaveMessageAsReview={async ({ courseId, frontPrompt, backReference }) => {
                    await addReviewCardFromChat({
                      courseId,
                      frontPrompt,
                      backReference,
                    });
                  }}
                  onClearMessages={clearHomeMessages}
                  onTriggerAction={(action, msg) => {
                    if (action.target === 'create_course' && action.suggestedCourse) {
                      const sc = action.suggestedCourse;
                      const existing = courses.find(
                        (c) => c.name.trim().toLowerCase() === sc.name.trim().toLowerCase()
                      );
                      if (existing) {
                        selectCourse(existing.id);
                        return;
                      }
                      void (async () => {
                        const created = await createCourse({
                          name: sc.name,
                          category: sc.category,
                          description: sc.description,
                        });
                        if (msg?.content) {
                          await addQuickNoteCapture({
                            courseId: created.id,
                            title: sc.name,
                            extractedMarkdown: msg.content,
                            kind: 'board_photo',
                          });
                        }
                        selectCourse(created.id);
                        setImportStatus(t.homeCourseCreatedToast(created.name));
                        window.setTimeout(() => setImportStatus(null), 3000);
                      })();
                    } else if (action.target === 'capture' && action.captureId) {
                      openCaptureInspector(action.captureId);
                    } else if (action.target === 'reader' && action.documentId) {
                      openDocumentInReader(action.documentId, action.location ?? null);
                    } else if (action.target === 'apprentice' && action.sessionId) {
                      selectSession(action.sessionId);
                    } else if (action.target === 'apprentice') {
                      setActiveView('apprentice');
                    } else if (action.target === 'course' && action.courseId) {
                      selectCourse(action.courseId);
                    } else if (action.target === 'course') {
                      setActiveView('courses');
                    }
                  }}
                  onOpenCitation={(cit) => {
                    if (cit.documentId) {
                      openDocumentInReader(cit.documentId, cit.location ?? null);
                    } else if (cit.sessionId) {
                      selectSession(cit.sessionId);
                    } else {
                      selectCourse(cit.courseId);
                    }
                  }}
                  onGradeReviewCard={gradeReviewCard}
                  onDismissReviewCard={dismissReviewCard}
                  onReviewWithApprentice={(courseId, prompt) => {
                    void createFreeTalkSession({
                      courseId,
                      initialMessage: t.reviewStartPrompt(prompt),
                    });
                  }}
                />
              )}

              {/* VIEW 2: Course Workspace */}
              {view === 'courses' && (
          <Suspense fallback={<ViewFallback />}>
          <CourseWorkspace
            courses={courses}
            activeCourseId={activeCourseId}
            documents={documents}
            annotations={annotations}
            captures={captures}
            sessions={sessions}
            isGeneratingQuestions={isGeneratingQuestions}
            isAnalyzingCapture={isAnalyzingCapture}
            onSelectCourse={selectCourse}
            onCreateCourse={async (params) => {
              await createCourse(params);
            }}
            onUpdateCourse={updateCourse}
            onDeleteCourse={deleteCourse}
            onAddReviewCard={async (params) => {
              await addReviewCardFromChat(params);
            }}
            onRemoveDocument={removeDocument}
            onOpenDocument={openDocumentInReader}
            onLaunchApprenticeFromDoc={async (courseId, documentId) => {
              await launchApprenticeFromDocument({ courseId, documentId });
            }}
            onAddAnnotation={async (params) => {
              await addAnnotation(params);
            }}
            onUpdateAnnotation={updateAnnotation}
            onDeleteAnnotation={deleteAnnotation}
            onAddQuickNote={async (params) => {
              await addQuickNoteCapture(params);
            }}
            onCaptureBoardImage={async ({ courseId, imageDataUrl, fileName }) => {
              await captureBoardImage({
                courseId,
                imageDataUrl,
                fileName,
                kind: 'board_photo',
                openInspector: true,
              });
            }}
            onInspectCapture={(captureId) => openCaptureInspector(captureId)}
            onDeleteCapture={deleteCapture}
            onOpenSession={selectSession}
            onCreateFreeTalkInCourse={async (courseId) => {
              await createFreeTalkSession({ courseId });
            }}
            onOpenNewApprenticeModal={() => setNewModalOpen(true)}
            onGenerateCourseExam={generateCourseExamQuestions}
            onRunCourseExamQuestion={runCourseExamQuestion}
          />
          </Suspense>
        )}

              {/* VIEW 3: Interactive Reader Workspace */}
              {view === 'reader' && (
          <Suspense fallback={<ViewFallback />}>
          <ReaderWorkspace
            courses={courses}
            documents={documents}
            annotations={annotations}
            captures={captures}
            connections={connections}
            dismissedConnectionKeys={dismissedConnectionKeys}
            sessions={sessions}
            activeDocumentId={activeDocumentId}
            targetLocation={readerTargetLocation}
            isAssisting={isAssistingReader}
            isCheckingSketch={isAnalyzingCapture}
            isLaunchingApprentice={isGeneratingQuestions}
            getDocumentBlob={getDocumentBlob}
            onSelectDocument={openDocumentInReader}
            onBackToCourse={selectCourse}
            onAssistSelection={assistReaderSelection}
            onAddAnnotation={addAnnotation}
            onUpdateAnnotation={updateAnnotation}
            onDeleteAnnotation={deleteAnnotation}
            onAddConnection={addConnection}
            onDeleteConnection={deleteConnection}
            onDismissAutoConnection={dismissAutoConnection}
            onInspectCapture={(captureId) => openCaptureInspector(captureId)}
            onLaunchApprentice={async (params) => {
              await launchApprenticeFromDocument(params);
            }}
            onCheckSketch={checkHandwritingSketch}
            onSaveSketchCapture={async ({
              courseId,
              title,
              extractedMarkdown,
              linkedDocLocation,
              mediaDataUrl,
              launchApprentice,
            }) => {
              const saved = await addQuickNoteCapture({
                courseId,
                title,
                extractedMarkdown,
                linkedDocLocation,
                kind: 'sketch',
                mediaDataUrl,
              });
              if (launchApprentice) {
                await launchApprenticeFromCapture(saved.id);
              }
            }}
            onOpenSession={selectSession}
            onCapturePdfRegion={async ({
              courseId,
              documentId,
              location,
              imageDataUrl,
              launchApprentice,
            }) => {
              const docName = documents.find((d) => d.id === documentId)?.fileName ?? 'PDF';
              const cap = await captureBoardImage({
                courseId,
                imageDataUrl,
                fileName: `${docName} (${location}).png`,
                kind: 'problem_photo',
                linkedDocLocation: location,
                openInspector: !launchApprentice,
              });
              if (launchApprentice && cap?.id) {
                await launchApprenticeFromCapture(cap.id);
              }
            }}
          />
          </Suspense>
        )}

              {/* VIEW 4: Signature Electronic Apprentice Workspace (100% Preserved & Enhanced) */}
              {view === 'apprentice' && (
          <>
            {/* Sliding Left Topics Sidebar (Overlay drawer on mobile, inline pane on desktop) */}
            {isMobileViewport && sidebarOpen && (
              <div
                onClick={() => setSidebarOpen(false)}
                className="animate-ea-fade-in fixed inset-0 z-40 bg-[#1c1917]/30 backdrop-blur-[2px] md:hidden"
              />
            )}
            <aside
              aria-hidden={!sidebarOpen}
              className={
                isMobileViewport
                  ? `fixed inset-y-0 left-0 z-50 flex w-[84vw] max-w-[300px] flex-col border-r border-[#e7e0d9] bg-[#faf6f2] shadow-2xl transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      sidebarOpen ? 'translate-x-0' : '-translate-x-full pointer-events-none'
                    }`
                  : `ea-drawer-transition shrink-0 overflow-hidden bg-[#f7f3ee] ${
                      sidebarOpen
                        ? 'w-[244px] border-r border-[#e7e0d9] opacity-100'
                        : 'pointer-events-none w-0 border-r-0 border-transparent opacity-0'
                    }`
              }
            >
              <div
                className={
                  isMobileViewport
                    ? 'pt-safe flex h-full w-full flex-col'
                    : `flex h-full w-[244px] flex-col transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        sidebarOpen ? 'translate-x-0' : '-translate-x-3'
                      }`
                }
              >
                <div className="flex items-center justify-between border-b border-[#e7e0d9] px-4 py-3.5">
                  <span className="text-xs font-semibold text-[#1c1917]">{t.sidebarTitle}</span>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        void createFreeTalkSession();
                        if (isMobileViewport) setSidebarOpen(false);
                      }}
                      className="text-xs font-medium text-[#6e6760] transition-colors hover:text-[#1c1917] cursor-pointer"
                    >
                      {t.sidebarNewFreeTalk}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNewModalOpen(true);
                        if (isMobileViewport) setSidebarOpen(false);
                      }}
                      className="text-xs font-medium text-[#6e6760] transition-colors hover:text-[#1c1917] cursor-pointer"
                    >
                      {t.sidebarNewTopic}
                    </button>
                  </div>
                </div>

                <div className="flex-1 space-y-1 overflow-y-auto p-2">
                  {sessions.length === 0 ? (
                    <div className="px-3 py-8 text-center text-xs text-[#9b938b]">
                      {t.sidebarEmpty}
                    </div>
                  ) : (
                    [...sessions]
                      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
                      .map((s) => {
                        const active = s.id === activeSession?.id;
                        const isFreeTalk = (s.brain.sessionMode ?? s.mode) === 'freetalk';
                        const linkedCourse = s.courseId
                          ? courses.find((c) => c.id === s.courseId)
                          : undefined;
                        const isRenaming = renamingSessionId === s.id;
                        return (
                          <div
                            key={s.id}
                            onClick={() => {
                              if (isRenaming) return;
                              selectSession(s.id);
                              if (isMobileViewport) setSidebarOpen(false);
                            }}
                            className={`group flex items-center justify-between gap-1.5 rounded-xl px-3 py-2.5 text-left transition-all duration-200 cursor-pointer ${
                              active
                                ? 'bg-white text-[#1c1917] copilot-card-shadow'
                                : 'text-[#57534e] hover:bg-[#efeae4]'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              {isRenaming ? (
                                <input
                                  type="text"
                                  autoFocus
                                  value={renamingSessionTitle}
                                  onClick={(e) => e.stopPropagation()}
                                  onFocus={(e) => e.currentTarget.select()}
                                  onChange={(e) => setRenamingSessionTitle(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      const next = renamingSessionTitle.trim();
                                      setRenamingSessionId(null);
                                      if (next && next !== s.title) void renameSession(s.id, next);
                                    } else if (e.key === 'Escape') {
                                      e.preventDefault();
                                      cancelSessionRenameRef.current = true;
                                      setRenamingSessionId(null);
                                    }
                                  }}
                                  onBlur={() => {
                                    if (cancelSessionRenameRef.current) {
                                      cancelSessionRenameRef.current = false;
                                      return;
                                    }
                                    const next = renamingSessionTitle.trim();
                                    setRenamingSessionId(null);
                                    if (next && next !== s.title) void renameSession(s.id, next);
                                  }}
                                  className="w-full rounded-md border border-[#1c1917] bg-[#faf6f2] px-1.5 py-0.5 text-xs font-medium text-[#1c1917] focus:outline-none"
                                />
                              ) : (
                                <div className="flex items-center gap-1.5">
                                  {s.pinned && (
                                    <Pin className="h-2.5 w-2.5 shrink-0 text-amber-600" />
                                  )}
                                  <span className="truncate text-xs font-medium">{s.title}</span>
                                  {isFreeTalk && (
                                    <span className="shrink-0 rounded bg-[#ece6df] px-1 py-0.5 text-[9px] font-medium text-[#6e6760]">
                                      {t.freeTalkBadge}
                                    </span>
                                  )}
                                </div>
                              )}
                              <div className="mt-0.5 flex items-center gap-1.5 truncate font-mono text-[10px] text-[#9b938b]">
                                {linkedCourse && (
                                  <span className="inline-flex shrink-0 items-center gap-1">
                                    <span
                                      className="h-1.5 w-1.5 rounded-full"
                                      style={{ backgroundColor: linkedCourse.accentColor }}
                                    />
                                    <span className="max-w-[68px] truncate font-sans">
                                      {linkedCourse.name.split('·')[0].trim()}
                                    </span>
                                  </span>
                                )}
                                <span className="truncate">
                                  {t.sidebarStats(s.brain.concepts.length, s.brain.masteryScore)}
                                </span>
                              </div>
                            </div>
                            {!isRenaming && (
                              <button
                                type="button"
                                data-session-menu-trigger={s.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (sessionActionMenu?.sessionId === s.id) {
                                    setSessionActionMenu(null);
                                    return;
                                  }
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  const menuWidth = 148;
                                  const menuHeight = 128;
                                  const left = Math.max(
                                    12,
                                    Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12)
                                  );
                                  const top =
                                    rect.bottom + menuHeight + 8 > window.innerHeight
                                      ? Math.max(12, rect.top - menuHeight - 4)
                                      : rect.bottom + 4;
                                  setSessionActionMenu({ sessionId: s.id, top, left });
                                }}
                                title={t.homeChatMoreActions}
                                aria-label={t.homeChatMoreActions}
                                className={`shrink-0 rounded p-1 transition-all duration-150 cursor-pointer ${
                                  sessionActionMenu?.sessionId === s.id
                                    ? 'bg-[#e8e1da] text-[#1c1917] opacity-100'
                                    : 'text-[#9b938b] opacity-70 sm:opacity-0 sm:group-hover:opacity-100 hover:bg-[#e8e1da] hover:text-[#1c1917]'
                                }`}
                              >
                                <MoreHorizontal className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })
                  )}
                </div>
              </div>
            </aside>

            {/* Center Minimal Paper Canvas */}
            <div className="flex min-w-0 flex-1 flex-col">
              {activeSession && (
                <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-5 pt-3.5 pb-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    {renamingSessionId === activeSession.id ? (
                      <input
                        type="text"
                        autoFocus
                        value={renamingSessionTitle}
                        onChange={(e) => setRenamingSessionTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const next = renamingSessionTitle.trim();
                            setRenamingSessionId(null);
                            if (next) void renameSession(activeSession.id, next);
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            setRenamingSessionId(null);
                          }
                        }}
                        onBlur={() => {
                          const next = renamingSessionTitle.trim();
                          setRenamingSessionId(null);
                          if (next && next !== activeSession.title) {
                            void renameSession(activeSession.id, next);
                          }
                        }}
                        className="min-w-[140px] max-w-[320px] rounded-xl border border-[#1c1917] bg-white px-2.5 py-1 text-lg font-semibold text-[#1c1917] focus:outline-none sm:text-xl"
                      />
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => setSidebarOpen((v) => !v)}
                          className="truncate text-xl font-semibold tracking-tight text-[#1c1917] transition-opacity hover:opacity-75 sm:text-2xl cursor-pointer"
                        >
                          {activeSession.title}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingSessionId(activeSession.id);
                            setRenamingSessionTitle(activeSession.title);
                          }}
                          title={t.sessionRename}
                          className="shrink-0 rounded-lg p-1 text-[#9b938b] transition-colors hover:bg-[#efeae4] hover:text-[#1c1917] cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {courses.length > 0 && (() => {
                      const linkedCourse = activeSession.courseId
                        ? courses.find((c) => c.id === activeSession.courseId)
                        : undefined;
                      return (
                        <div ref={sessionCourseMenuRef} className="relative">
                          <button
                            type="button"
                            onClick={(e) => {
                              if (!sessionCourseMenuOpen) {
                                const rect = e.currentTarget.getBoundingClientRect();
                                const alignRight =
                                  rect.right >= 220 && window.innerWidth - rect.left < 220;
                                setSessionCourseMenuAlign(alignRight ? 'right' : 'left');
                              }
                              setSessionCourseMenuOpen((v) => !v);
                            }}
                            title={t.sessionCourseLinkTitle}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e0d9] bg-white px-2.5 py-1 text-[11px] font-medium text-[#57534e] copilot-card-shadow transition-colors hover:border-[#1c1917] hover:text-[#1c1917] cursor-pointer"
                          >
                            {linkedCourse ? (
                              <>
                                <span
                                  className="h-2 w-2 shrink-0 rounded-full"
                                  style={{ backgroundColor: linkedCourse.accentColor }}
                                />
                                <span className="max-w-[110px] truncate">
                                  {linkedCourse.name.split('·')[0].trim()}
                                </span>
                              </>
                            ) : (
                              <span>{t.sessionCourseUnlinked}</span>
                            )}
                            <ChevronDown className="h-3 w-3 opacity-65" />
                          </button>

                          {sessionCourseMenuOpen && (
                            <div
                              className={`animate-ea-fade-up absolute ${
                                sessionCourseMenuAlign === 'right' ? 'right-0' : 'left-0'
                              } top-full z-30 mt-1.5 min-w-[180px] max-w-[min(260px,calc(100vw-2rem))] max-h-[55vh] overflow-y-auto overflow-x-hidden rounded-xl border border-[#e7e0d9] bg-white py-1 shadow-lg`}
                            >
                              {courses.map((course) => {
                                const selected = activeSession.courseId === course.id;
                                return (
                                  <button
                                    key={course.id}
                                    type="button"
                                    onClick={() => {
                                      setSessionCourseMenuOpen(false);
                                      void setSessionCourse(activeSession.id, course.id);
                                    }}
                                    className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                                      selected
                                        ? 'bg-[#f5f0eb] font-medium text-[#1c1917]'
                                        : 'text-[#57534e] hover:bg-[#faf6f2] hover:text-[#1c1917]'
                                    }`}
                                  >
                                    <span
                                      className="h-2 w-2 shrink-0 rounded-full"
                                      style={{ backgroundColor: course.accentColor }}
                                    />
                                    <span className="truncate">{course.name}</span>
                                  </button>
                                );
                              })}
                              {activeSession.courseId && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSessionCourseMenuOpen(false);
                                    void setSessionCourse(activeSession.id, undefined);
                                  }}
                                  className="mt-0.5 flex w-full items-center border-t border-[#f0eae4] px-3 py-1.5 text-left text-[11px] text-[#78716c] hover:bg-[#faf6f2] hover:text-[#1c1917] cursor-pointer"
                                >
                                  {t.sessionCourseUnlink}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    {activeSession.linkedDocumentId && (
                      <button
                        type="button"
                        onClick={() =>
                          openDocumentInReader(
                            activeSession.linkedDocumentId!,
                            activeSession.linkedLocation ?? null
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-full border border-[#e7e0d9] bg-white px-2.5 py-1 text-[11px] font-medium text-[#1c1917] copilot-card-shadow hover:border-[#1c1917] cursor-pointer"
                      >
                        <BookOpen className="h-3 w-3 text-amber-700" />
                        {t.readerBackToSource}
                      </button>
                    )}

                    {activeSession.linkedCaptureId && (
                      <button
                        type="button"
                        onClick={() => openCaptureInspector(activeSession.linkedCaptureId!)}
                        className="inline-flex items-center gap-1 rounded-full border border-[#e7e0d9] bg-white px-2.5 py-1 text-[11px] font-medium text-[#1c1917] copilot-card-shadow hover:border-[#1c1917] cursor-pointer"
                      >
                        <ScanText className="h-3 w-3 text-amber-700" />
                        {t.captureInspectTitle}
                      </button>
                    )}

                    {activeSessionDocuments.map((doc) => (
                      <span
                        key={doc.id}
                        title={doc.scannedPagesWarning || doc.fileName}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e0d9] bg-white px-2.5 py-1 text-[11px] font-medium text-[#57534e] copilot-card-shadow"
                      >
                        <FileText className="h-3 w-3 shrink-0 text-[#78716c]" />
                        <span className="text-[#9b938b]">{t.examinerRefBadge}</span>
                        <span className="max-w-[140px] truncate text-[#1c1917]">
                          {doc.fileName}
                        </span>
                        {doc.pageCount && (
                          <span className="font-mono text-[10px] text-[#9b938b]">
                            {doc.pageCount}
                            {t.pageUnit}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => void removeDocument(doc.id)}
                          title={t.removeRefDoc}
                          className="rounded-full p-0.5 text-[#9b938b] hover:bg-[#f3eeea] hover:text-[#1c1917] cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                </header>
              )}

              {!activeSession ? (
                <div
                  ref={apprenticeLandingStageRef}
                  className="animate-ea-fade-up flex min-h-0 flex-1 flex-col items-center justify-center px-6 pb-[68px] md:pb-0"
                >
                  <div
                    ref={apprenticeLandingBodyRef}
                    className="flex w-full flex-col items-center will-change-transform"
                  >
                  <div className="mb-3 animate-ea-float">
                    <ApprenticeMark emotion="curious" stage="blank" size={56} />
                  </div>
                  <h2 className="mb-7 text-center text-2xl font-semibold tracking-tight text-[#1c1917]">
                    {t.landingHeading}
                  </h2>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const text = landingDraft.trim();
                      if (!text || isTeaching) return;
                      setLandingDraft('');
                      void createFreeTalkSession({ initialMessage: text });
                    }}
                    className="w-full max-w-[640px] rounded-[22px] bg-white px-3.5 pt-2.5 pb-2 copilot-composer-shadow"
                  >
                    <textarea
                      value={landingDraft}
                      onChange={(e) => setLandingDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          const text = landingDraft.trim();
                          if (!text || isTeaching) return;
                          setLandingDraft('');
                          void createFreeTalkSession({ initialMessage: text });
                        }
                      }}
                      placeholder={t.landingPlaceholder}
                      rows={2}
                      disabled={isTeaching}
                      className="w-full max-h-[44px] resize-none bg-transparent px-1 text-[14.5px] leading-[1.35] text-[#1c1917] placeholder:text-[#9b938b] focus:outline-none disabled:opacity-60"
                    />
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <span className="rounded-full bg-[#f3eeea] px-2.5 py-1 text-[11px] font-medium text-[#57534e]">
                        {t.landingModeBadge}
                      </span>
                      <button
                        type="submit"
                        disabled={!landingDraft.trim() || isTeaching}
                        title={t.landingSendTitle}
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1c1917] text-white transition-all duration-200 hover:bg-[#332e2b] active:scale-90 disabled:cursor-not-allowed disabled:bg-[#e7e0d9] disabled:text-[#a8a29e] cursor-pointer"
                      >
                        {isTeaching ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <ArrowUp className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </form>

                  <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setNewModalOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e0d9] bg-white px-4 py-2 text-xs font-medium text-[#3f3a36] copilot-card-shadow transition-all duration-200 hover:border-[#cfc6bd] hover:text-[#1c1917] active:scale-[0.97] cursor-pointer"
                    >
                      <SquarePen className="h-3.5 w-3.5" />
                      {t.landingNewStructured}
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e0d9] bg-white px-4 py-2 text-xs font-medium text-[#3f3a36] copilot-card-shadow transition-all duration-200 hover:border-[#cfc6bd] hover:text-[#1c1917] active:scale-[0.97] cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {t.landingImport}
                    </button>
                  </div>
                  </div>
                </div>
              ) : (
                <div key={activeTab} className="animate-ea-fade-in flex min-h-0 flex-1 flex-col">
                  <Suspense fallback={<ViewFallback />}>
                  {activeTab === 'chat' ? (
                    <ChatPanel
                      sessionId={activeSession.id}
                      sessionMode={
                        activeSession.brain.sessionMode ?? activeSession.mode ?? 'structured'
                      }
                      apprenticeName={activeSession.brain.apprenticeName}
                      emotion={activeSession.lastEmotion}
                      knowledgeStage={knowledgeStage}
                      readyForExam={
                        activeSession.brain.gaps.every((g) => g.resolved) &&
                        (activeSession.brain.rules.some((r) => r.origin !== 'foundation') ||
                          activeSession.brain.concepts.some((c) => c.origin !== 'foundation'))
                      }
                      messages={activeSession.brain.messages}
                      gaps={activeSession.brain.gaps}
                      concepts={activeSession.brain.concepts}
                      rules={activeSession.brain.rules}
                      draftText={draftTeachingText}
                      isTeaching={isTeaching}
                      streamingReply={streamingTeachingReply}
                      highlightedMessageId={highlightedMessageId}
                      starterPrompts={activePreset?.starterPrompts ?? []}
                      brainPanelOpen={effectiveBrainOpen}
                      ttsVoiceURI={settings.ttsVoiceURI}
                      ttsRate={settings.ttsRate}
                      onDraftChange={setDraftTeachingText}
                      onSend={(text, images) => void sendTeaching(text, images)}
                      onStop={stopTeaching}
                      onInspectBrainNode={(nodeId) => {
                        setBrainPanelOpen(true);
                        setUserToggledBrain(true);
                        if (nodeId) focusGraphNode(nodeId);
                      }}
                      onAttachDocuments={async (drafts) => {
                        await attachDocumentsToSession(activeSession.id, drafts);
                        const warnings = drafts
                          .map((d) => d.scannedPagesWarning)
                          .filter((w): w is string => Boolean(w));
                        const warnSuffix =
                          warnings.length > 0 ? t.docWarnNote(warnings.join('；')) : '';
                        setImportStatus(t.docMountedToast(warnSuffix));
                        setTimeout(() => setImportStatus(null), 4000);
                      }}
                      onClearHighlight={clearHighlightedMessage}
                      onGoToExam={() => setActiveTab('exam')}
                      onOpenNewModal={() => setNewModalOpen(true)}
                      onToggleBrainPanel={toggleBrainPanel}
                    />
                  ) : (
                    <ExamPanel
                      apprenticeName={activeSession.brain.apprenticeName}
                      brain={activeSession.brain}
                      questions={activeSession.questions}
                      selectedQuestionId={selectedQuestionId}
                      examHistory={activeSession.examHistory}
                      isExamining={isExamining}
                      isGeneratingQuestions={isGeneratingQuestions}
                      hasBrainKnowledge={hasBrainContent}
                      linkedDocumentId={activeSession.linkedDocumentId}
                      onOpenLinkedDocument={openDocumentInReader}
                      linkedCaptureId={activeSession.linkedCaptureId}
                      onOpenLinkedCapture={(captureId) => openCaptureInspector(captureId)}
                      onSelectQuestion={selectQuestion}
                      onRunExam={(q) => void runExam(q)}
                      onRunAllUnpassed={() => void runAllUnpassedExams()}
                      onGenerateFromBrain={() => void generateExamQuestionFromBrain()}
                      onAddCustomQuestion={(q) => void addCustomQuestion(q)}
                      onUpdateQuestion={(qid, patch) => void updateExamQuestion(qid, patch)}
                      onDeleteQuestion={(qid) => void deleteExamQuestion(qid)}
                      onTraceMessage={(msgId) => focusMessage(msgId)}
                      onHighlightNode={(nodeId) => {
                        setBrainPanelOpen(true);
                        setUserToggledBrain(true);
                        focusGraphNode(nodeId);
                      }}
                      onBackToTeach={() => setActiveTab('chat')}
                    />
                  )}
                  </Suspense>
                </div>
              )}
            </div>

            {/* Draggable Split Handle (Desktop) */}
            {effectiveBrainOpen && !isMobileViewport && (
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label={t.resizeDividerTitle}
                title={t.resizeDividerTitle}
                onPointerDown={handleBrainResizeStart}
                onDoubleClick={handleBrainResizeReset}
                className="group relative z-20 -mx-1.5 flex w-3 shrink-0 cursor-col-resize select-none items-center justify-center"
              >
                <div
                  className={`h-full w-px transition-colors duration-150 ${
                    isResizingBrain
                      ? 'bg-[#1c1917]'
                      : 'bg-[#e7e0d9] group-hover:bg-[#a8a29e]'
                  }`}
                />
                <div
                  className={`pointer-events-none absolute h-9 w-1 rounded-full transition-all duration-150 ${
                    isResizingBrain
                      ? 'scale-y-110 bg-[#1c1917] opacity-100'
                      : 'bg-[#a8a29e] opacity-0 group-hover:opacity-100'
                  }`}
                />
              </div>
            )}

            {/* Resizable Right Brain Inspector Pane (Smooth slide-in/out drawer on mobile, resizable side pane on desktop) */}
            {isMobileViewport && apprenticeMounted && activeSession && (
              <div
                onClick={() => {
                  setUserToggledBrain(true);
                  setBrainPanelOpen(false);
                }}
                aria-hidden={!effectiveBrainOpen}
                className={`fixed inset-0 z-40 bg-[#1c1917]/28 transition-opacity duration-300 ${
                  effectiveBrainOpen
                    ? 'opacity-100 pointer-events-auto'
                    : 'opacity-0 pointer-events-none'
                }`}
              />
            )}
            <aside
              aria-hidden={!effectiveBrainOpen}
              style={
                isMobileViewport
                  ? undefined
                  : { width: effectiveBrainOpen ? clampedBrainWidth : 0 }
              }
              className={
                isMobileViewport
                  ? `fixed inset-y-0 right-0 z-50 flex w-[92vw] max-w-[440px] flex-col border-l border-[#e7e0d9] bg-[#f7f3ee] shadow-2xl transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      effectiveBrainOpen
                        ? 'translate-x-0 pointer-events-auto'
                        : 'translate-x-full pointer-events-none'
                    }`
                  : `shrink-0 overflow-hidden bg-[#f7f3ee] ${
                      isResizingBrain ? 'transition-none' : 'ea-drawer-transition'
                    } ${effectiveBrainOpen ? 'opacity-100' : 'pointer-events-none opacity-0'}`
              }
            >
              <div
                style={isMobileViewport ? undefined : { width: clampedBrainWidth }}
                className={`flex h-full flex-col ${
                  isMobileViewport
                    ? 'pt-safe'
                    : `${
                        isResizingBrain
                          ? 'transition-none'
                          : 'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'
                      } ${effectiveBrainOpen ? 'translate-x-0' : 'translate-x-4'}`
                }`}
              >
                {activeSession && (
                  <>
                    <ApprenticeAvatar
                      brain={activeSession.brain}
                      emotion={activeSession.lastEmotion}
                      isThinking={isTeaching || isExamining}
                      onClose={() => {
                        setUserToggledBrain(true);
                        setBrainPanelOpen(false);
                      }}
                    />
                    <Suspense fallback={<ViewFallback />}>
                    <BrainGraph
                      brain={activeSession.brain}
                      documents={activeSessionDocuments}
                      isExtractingOutline={isExtractingOutline}
                      blamedRuleIds={activeBlamedRuleIds}
                      blamedConceptIds={activeBlamedConceptIds}
                      highlightedNodeId={highlightedNodeId}
                      isPanelOpen={effectiveBrainOpen}
                      resizeTick={brainResizeTick}
                      onTraceMessage={(msgId) => focusMessage(msgId)}
                      onPickGapToAnswer={(gapQ) => {
                        setActiveTab('chat');
                        setDraftTeachingText(t.chatQuickAnswerPrefix(gapQ));
                        if (isMobileViewport) setBrainPanelOpen(false);
                      }}
                      onPickKeyPointToTeach={(title) => {
                        setActiveTab('chat');
                        setDraftTeachingText(t.teachKeyPointPrefix(title));
                        if (isMobileViewport) setBrainPanelOpen(false);
                      }}
                      onExtractOutlines={() => void extractOutlinesForSession(activeSession.id)}
                      onFocusNode={(nodeId) => focusGraphNode(nodeId)}
                      onUpdateConcept={(cid, patch) =>
                        void updateBrainConcept(activeSession.id, cid, patch)
                      }
                      onDeleteConcept={(cid) => void deleteBrainConcept(activeSession.id, cid)}
                      onUpdateRule={(rid, patch) =>
                        void updateBrainRule(activeSession.id, rid, patch)
                      }
                      onDeleteRule={(rid) => void deleteBrainRule(activeSession.id, rid)}
                    />
                    </Suspense>
                  </>
                )}
              </div>
            </aside>
          </>
        )}
              {/* VIEW 5: Mobile 2-Column Bento Hub */}
              {view === 'hub' && (
                <Suspense fallback={<ViewFallback />}>
                <MobileHubView
                  courses={courses}
                  documents={documents}
                  annotations={annotations}
                  captures={captures}
                  sessions={sessions}
                  conversations={homeConversations}
                  isAnalyzingCapture={isAnalyzingCapture}
                  dueReviewCount={dueReviewCount}
                  mobileKeyboardOpen={isMobileViewport && mobileKeyboardOpen}
                  onOpenCourses={() => setActiveView('courses')}
                  onOpenReader={() => setActiveView('reader')}
                  onOpenReview={() => setReviewCenterOpen(true)}
                  onOpenDocument={openDocumentInReader}
                  onOpenSession={selectSession}
                  onOpenConversation={selectHomeConversation}
                  onInspectCapture={(captureId) => openCaptureInspector(captureId)}
                  onCaptureBoardPhoto={async ({ courseId, imageDataUrl, fileName }) => {
                    await captureBoardImage({
                      courseId,
                      imageDataUrl,
                      fileName,
                      kind: 'board_photo',
                      openInspector: true,
                    });
                  }}
                />
                </Suspense>
              )}
            </div>
          );
        })}
      </div>

      {/* Mobile Fixed Overlay 3-Slot Swipeable Pill Bottom Dock (< md)
          Anchored via frozen screen-bottom top Y so it stays always visible, never flashes on tap,
          and remains naturally behind the rising soft keyboard without lifting up */}
      {(() => {
        const activeDockIndex =
          activeView === 'today' ? 0 : activeView === 'apprentice' ? 1 : 2;

        const handleDockPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
          dockSwipeStartRef.current = {
            x: e.clientX,
            y: e.clientY,
            activeIndex: activeDockIndex,
          };
          suppressDockClickRef.current = false;
          setDockDragX(0);
        };

        const handleDockPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
          const start = dockSwipeStartRef.current;
          if (!start) return;
          const dx = e.clientX - start.x;
          const dy = e.clientY - start.y;
          if (!dockDragging && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
            setDockDragging(true);
            suppressDockClickRef.current = true;
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore pointer capture unsupported
            }
          }
          if (dockDragging || (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy))) {
            const slotWidth = (dockTrackRef.current?.clientWidth ?? 300) / 3;
            const minDrag = -start.activeIndex * slotWidth;
            const maxDrag = (2 - start.activeIndex) * slotWidth;
            setDockDragX(Math.max(minDrag, Math.min(maxDrag, dx)));
          }
        };

        const finishDockSwipe = (e: React.PointerEvent<HTMLDivElement>) => {
          const start = dockSwipeStartRef.current;
          if (!start) return;
          const dx = e.clientX - start.x;
          dockSwipeStartRef.current = null;
          setDockDragging(false);
          setDockDragX(0);

          const slotWidth = (dockTrackRef.current?.clientWidth ?? 300) / 3;
          let targetIdx = start.activeIndex;
          if (dx > Math.max(28, slotWidth * 1.15)) {
            targetIdx = Math.min(2, start.activeIndex + 2);
          } else if (dx > 28) {
            targetIdx = Math.min(2, start.activeIndex + 1);
          } else if (dx < -Math.max(28, slotWidth * 1.15)) {
            targetIdx = Math.max(0, start.activeIndex - 2);
          } else if (dx < -28) {
            targetIdx = Math.max(0, start.activeIndex - 1);
          }

          if (targetIdx !== start.activeIndex) {
            setActiveView(MOBILE_DOCK_SLOTS[targetIdx]);
          }
        };

        return (
          <nav
            style={{ top: `${mobileDockAnchorY}px` }}
            className="pb-safe fixed inset-x-0 z-30 flex -translate-y-full items-center justify-center bg-[#faf6f2]/95 px-6 pt-1.5 pb-2 backdrop-blur-xs md:hidden"
          >
            <div
              ref={dockTrackRef}
              onPointerDown={handleDockPointerDown}
              onPointerMove={handleDockPointerMove}
              onPointerUp={finishDockSwipe}
              onPointerCancel={finishDockSwipe}
              className="touch-none relative grid w-full max-w-[320px] grid-cols-3 items-center select-none"
            >
              {/* Animated sliding active pill */}
              <span
                aria-hidden="true"
                style={{
                  transform: `translate3d(calc(${activeDockIndex * 100}% + ${dockDragX}px), 0, 0)`,
                }}
                className={`pointer-events-none absolute inset-y-0 left-0 flex w-1/3 items-center justify-center ${
                  dockDragging
                    ? 'transition-none'
                    : 'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'
                }`}
              >
                <span className="h-10 w-16 rounded-full bg-[#1c1917] copilot-card-shadow" />
              </span>

              {(
                [
                  {
                    id: 'today' as const,
                    icon: Home,
                    label: t.navChat,
                    active: activeDockIndex === 0,
                    badge: false,
                  },
                  {
                    id: 'apprentice' as const,
                    icon: Brain,
                    label: t.navApprentice,
                    active: activeDockIndex === 1,
                    badge: activeBlamedRuleIds.length > 0 ? 'rose' : false,
                  },
                  {
                    id: 'hub' as const,
                    icon: LayoutGrid,
                    label: t.navHub,
                    active: activeDockIndex === 2,
                    badge: syncConflicts.length > 0 ? 'amber' : false,
                  },
                ] as const
              ).map((slot) => {
                const Icon = slot.icon;
                return (
                  <button
                    key={slot.id}
                    type="button"
                    aria-label={slot.label}
                    onClick={() => {
                      if (suppressDockClickRef.current) {
                        suppressDockClickRef.current = false;
                        return;
                      }
                      setActiveView(slot.id);
                    }}
                    className={`relative z-10 mx-auto flex h-10 w-16 items-center justify-center rounded-full transition-colors duration-200 active:scale-95 cursor-pointer ${
                      slot.active ? 'text-white gf-pill-active' : 'text-[#6e6760] hover:text-[#1c1917]'
                    }`}
                  >
                    <Icon
                      className={`h-[20px] w-[20px] transition-colors duration-200 ${
                        slot.id === 'apprentice' && slot.active ? 'text-amber-300' : ''
                      }`}
                      strokeWidth={1.9}
                    />
                    {slot.badge && (
                      <span
                        className={`absolute right-3.5 top-2 h-2 w-2 rounded-full ${
                          slot.badge === 'rose' ? 'bg-rose-500 animate-pulse' : 'bg-amber-500'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </nav>
        );
      })()}

      {/* Mobile Full-Height Home Chat History Drawer (< md, active only on 'today') */}
      <MobileDrawer
        open={mobileDrawerOpen && activeView === 'today'}
        conversations={homeConversations}
        activeConversationId={activeHomeConversationId}
        routingByConv={routingHomeByConv}
        onClose={() => setMobileDrawerOpen(false)}
        onSelectConversation={selectHomeConversation}
        onNewConversation={() => {
          startNewHomeConversation();
          setActiveView('today');
        }}
        onTogglePinConversation={(id) => void togglePinHomeConversation(id)}
        onRenameConversation={renameHomeConversation}
        onDeleteConversation={(id) => void deleteHomeConversation(id)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {/* Lazy-Mounted Modals (sticky after first open so close animations finish smoothly) */}
      {mountedModals.newSession && (
        <Suspense fallback={null}>
          <NewSessionModal
            open={newModalOpen}
            isGenerating={isGeneratingQuestions}
            onClose={() => setNewModalOpen(false)}
            onStartFreeTalk={async (params) => {
              await createFreeTalkSession(params);
            }}
            onSelectPreset={async (presetId, studentLevel) => {
              await createSessionFromPreset(presetId, studentLevel);
            }}
            onCreateCustom={async (params) => {
              await createCustomSession(params);
            }}
          />
        </Suspense>
      )}

      {mountedModals.reset && (
        <Suspense fallback={null}>
          <ResetBrainModal
            open={resetModalOpen}
            sessions={sessions}
            activeSessionId={activeSessionId}
            onClose={() => setResetModalOpen(false)}
            onConfirm={async (ids) => {
              await resetSessionsByIds(ids);
            }}
          />
        </Suspense>
      )}

      {mountedModals.settings && (
        <Suspense fallback={null}>
          <SettingsModal
            open={settingsOpen}
            activeTab={settingsTab}
            onTabChange={setSettingsTab}
            settings={settings}
            onClose={() => setSettingsOpen(false)}
            onSave={updateSettings}
            onTestConnection={testConnection}
            onLoadStorageBreakdown={getStorageBreakdown}
            onExportWorkspace={exportFullWorkspaceJson}
            onImportWorkspace={importFullWorkspaceJson}
            courses={courses}
            activeCourseId={activeCourseId}
            documents={documents}
            annotations={annotations}
            captures={captures}
            sessions={sessions}
            reviewCards={reviewCards}
            conversations={homeConversations}
            artifacts={artifacts}
            onSelectCourse={selectCourse}
            onOpenSession={selectSession}
            onSaveArtifact={saveStudioArtifact}
            onPolishArtifact={polishStudioArtifact}
            syncClient={syncClientRef.current!}
            syncState={syncState}
            currentHandoff={currentHandoff}
            latestCapture={captures[0] ?? null}
            activeSession={activeSession}
            syncOfflineQueue={syncOfflineQueue}
            syncConflicts={syncConflicts}
            buildWorkspaceSnapshot={buildWorkspaceSnapshot}
            onQueueSyncEnvelope={queueSyncEnvelope}
            onSetSyncOfflineQueue={setSyncOfflineQueue}
            onResolveSyncConflict={resolveSyncConflict}
          />
        </Suspense>
      )}

      {mountedModals.review && (
        <Suspense fallback={null}>
          <ReviewCenterDrawer
            open={reviewCenterOpen}
            courses={courses}
            reviewCards={reviewCards}
            ttsVoiceURI={settings.ttsVoiceURI}
            ttsRate={settings.ttsRate}
            onClose={() => setReviewCenterOpen(false)}
            onGradeCard={gradeReviewCard}
            onDeleteCard={deleteReviewCard}
            onAddCard={async (params) => {
              await addReviewCardFromChat(params);
            }}
            onUpdateCard={updateReviewCard}
            onImportCards={importReviewCards}
            onReviewWithApprentice={(courseId, prompt) => {
              void createFreeTalkSession({
                courseId,
                initialMessage: t.reviewStartPrompt(prompt),
              });
            }}
          />
        </Suspense>
      )}

      {mountedModals.capture && (
        <Suspense fallback={null}>
          <CaptureReviewDrawer
            capture={activeCapture}
            streamingCapture={streamingCapture}
            isLaunchingApprentice={isGeneratingQuestions}
            onClose={() => openCaptureInspector(null)}
            onUpdate={updateCapture}
            onLaunchApprentice={async (captureId) => {
              await launchApprenticeFromCapture(captureId);
            }}
          />
        </Suspense>
      )}

      {mountedModals.search && (
        <Suspense fallback={null}>
          <QuickSearchModal
            open={quickSearchOpen}
            courses={courses}
            documents={documents}
            annotations={annotations}
            captures={captures}
            sessions={sessions}
            conversations={homeConversations}
            activeCourseId={activeCourseId}
            onClose={() => setQuickSearchOpen(false)}
            onSelectCourse={selectCourse}
            onOpenDocument={openDocumentInReader}
            onOpenSession={selectSession}
            onOpenCapture={(captureId) => openCaptureInspector(captureId)}
            onOpenConversation={selectHomeConversation}
          />
        </Suspense>
      )}
    </div>
  );
}
