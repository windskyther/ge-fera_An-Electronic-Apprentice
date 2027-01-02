import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  ArrowUpRight,
  AtSign,
  BookmarkPlus,
  BookOpen,
  Brain,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  FileText,
  FolderKanban,
  FolderPlus,
  Globe,
  Loader2,
  Mic,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  ScanText,
  Search,
  Sparkles,
  Square,
  SquarePen,
  X,
} from 'lucide-react';
import {
  exportConversationToMarkdown,
  isCardDue,
  type Course,
  type HomeAnswerStyle,
  type HomeChatMessage,
  type HomeExplicitContextRef,
  type HomeRouteActionBadge,
  type ReferenceDocument,
  type ReviewCard,
  type ReviewQuality,
} from '@core/index.js';
import {
  ACCEPTED_DOCUMENT_EXTENSIONS,
  parseUploadedFileWithBinary,
  type ParsedDocumentWithBinary,
} from '../../core/documents/parser.js';
import { useI18n } from '../../i18n/index.js';
import {
  ACCEPTED_IMAGE_EXTENSIONS,
  compressImageToDataUrl,
  extractClipboardImages,
  isSupportedImageFile,
} from '../../platform/image.js';
import { startVoiceDictation, type VoiceDictationController } from '../../platform/speech.js';
import {
  getComputedTransformMetrics,
  useMobileComposerLift,
} from '../../hooks/useMobileComposerLift.js';
import { GeFeraWordmark } from '../Brand/GeFeraWordmark.js';
import { RichStudyText } from '../RichText/RichStudyText.js';
import { ImagePreviewModal, type PreviewImageItem } from '../Common/ImagePreviewModal.js';
import type { ApiProfile } from '../../store/db.js';

export interface StagedHomeImage {
  id: string;
  fileName: string;
  dataUrl: string;
}

interface HomeChatProps {
  messages: HomeChatMessage[];
  courses: Course[];
  documents?: ReferenceDocument[];
  activeConversationTitle?: string;
  reviewCards: ReviewCard[];
  dismissedReviewIds: string[];
  isRouting: boolean;
  routingStage?: 'searching' | 'thinking';
  streamingReply?: string;
  apiProfiles?: ApiProfile[];
  activeApiProfileId?: string;
  isLiveMode?: boolean;
  onSwitchApiProfile?: (profileId: string) => Promise<void>;
  onSend: (
    text: string,
    files: ParsedDocumentWithBinary[],
    images: Array<{ fileName: string; dataUrl: string }>,
    options?: {
      webSearch?: boolean;
      contextRefs?: HomeExplicitContextRef[];
      answerStyle?: HomeAnswerStyle;
    }
  ) => Promise<void>;
  onStop: () => void;
  onRegenerate: (options?: {
    webSearch?: boolean;
    contextRefs?: HomeExplicitContextRef[];
    answerStyle?: HomeAnswerStyle;
  }) => Promise<void>;
  onEditResend: (
    messageId: string,
    newContent: string,
    options?: {
      webSearch?: boolean;
      contextRefs?: HomeExplicitContextRef[];
      answerStyle?: HomeAnswerStyle;
    }
  ) => Promise<void>;
  onSaveMessageAsNote: (params: {
    courseId: string;
    title: string;
    content: string;
  }) => Promise<void>;
  onSaveMessageAsReview: (params: {
    courseId: string;
    frontPrompt: string;
    backReference: string;
  }) => Promise<void>;
  onClearMessages: () => Promise<void>;
  onTriggerAction: (action: HomeRouteActionBadge, message?: HomeChatMessage) => void;
  onOpenCitation: (citation: NonNullable<HomeChatMessage['citations']>[number]) => void;
  onGradeReviewCard: (cardId: string, quality: ReviewQuality) => Promise<void>;
  onDismissReviewCard: (cardId: string) => void;
  onReviewWithApprentice: (courseId: string, prompt: string) => void;
}

const ACTION_ICON = {
  course: FolderKanban,
  reader: BookOpen,
  apprentice: Brain,
  capture: ScanText,
  create_course: FolderPlus,
};

function stripMathMarkers(raw: string): string {
  return raw
    .replace(/\$\$([^$]+)\$\$/g, '$1')
    .replace(/\$([^$]+)\$/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\\[a-zA-Z]+/g, '')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function HomeChat({
  messages,
  courses,
  documents = [],
  activeConversationTitle,
  reviewCards,
  dismissedReviewIds,
  isRouting,
  routingStage,
  streamingReply = '',
  apiProfiles,
  activeApiProfileId,
  isLiveMode = false,
  onSwitchApiProfile,
  onSend,
  onStop,
  onRegenerate,
  onEditResend,
  onSaveMessageAsNote,
  onSaveMessageAsReview,
  onClearMessages,
  onTriggerAction,
  onOpenCitation,
  onGradeReviewCard,
  onDismissReviewCard,
  onReviewWithApprentice,
}: HomeChatProps) {
  const { lang, t } = useI18n();
  const [draft, setDraft] = useState('');
  const [stagedFiles, setStagedFiles] = useState<ParsedDocumentWithBinary[]>([]);
  const [stagedImages, setStagedImages] = useState<StagedHomeImage[]>([]);
  const [isParsing, setIsParsing] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [interimVoice, setInterimVoice] = useState('');
  const [webSearchEnabled, setWebSearchEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('gf_home_web_search') === '1';
    } catch {
      return false;
    }
  });
  const [fileErr, setFileErr] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [activeReviewId, setActiveReviewId] = useState<string | null>(null);
  const [isClosingDrawer, setIsClosingDrawer] = useState(false);
  const [answerRevealed, setAnswerRevealed] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [contextRefs, setContextRefs] = useState<HomeExplicitContextRef[]>([]);
  const [answerStyle, setAnswerStyle] = useState<HomeAnswerStyle>('default');
  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionIndex, setMentionIndex] = useState(0);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [styleSubmenuOpen, setStyleSubmenuOpen] = useState(false);
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState('');
  const [chatSearchIndex, setChatSearchIndex] = useState(0);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [imagePreview, setImagePreview] = useState<{
    images: PreviewImageItem[];
    initialIndex: number;
  } | null>(null);
  const [saveMenu, setSaveMenu] = useState<{ msgId: string; kind: 'note' | 'review' } | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<{
    msgId: string;
    kind: 'note' | 'review';
    label: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const chatSearchMarksRef = useRef<HTMLElement[]>([]);
  const [chatSearchHitCount, setChatSearchHitCount] = useState(0);
  const mentionMenuRef = useRef<HTMLDivElement | null>(null);
  const plusMenuRef = useRef<HTMLDivElement | null>(null);
  const closeDrawerTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const saveFeedbackTimerRef = useRef<number | null>(null);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);
  const saveMenuRef = useRef<HTMLDivElement | null>(null);
  const voiceCtrlRef = useRef<VoiceDictationController | null>(null);

  // Mobile FLIP smooth transitions for Logo (30% damped lift) & Composer on soft keyboard open/close
  const emptyStageRef = useRef<HTMLDivElement | null>(null);
  const logoWrapRef = useRef<HTMLDivElement | null>(null);
  const emptyComposerWrapRef = useRef<HTMLDivElement | null>(null);
  const activeStageRef = useRef<HTMLDivElement | null>(null);
  const activeComposerWrapRef = useRef<HTMLDivElement | null>(null);

  const isEmptyState = messages.length === 0 && !isRouting;

  useEffect(() => {
    if (!isEmptyState || typeof window === 'undefined' || typeof ResizeObserver === 'undefined') {
      return;
    }
    const stage = emptyStageRef.current;
    if (!stage) return;

    let restHeight = stage.clientHeight;
    let lastNaturalLogoTop = logoWrapRef.current?.getBoundingClientRect().top ?? 0;
    let restLogoTop = lastNaturalLogoTop;
    let lastNaturalCompTop = emptyComposerWrapRef.current?.getBoundingClientRect().top ?? 0;
    let lastHeight = stage.clientHeight;
    let rafId: number | null = null;

    // Re-sample exact resting coordinates once the 300ms mount fade-up finishes
    const settleTimer = window.setTimeout(() => {
      if (window.innerWidth >= 768) return;
      const h = stage.clientHeight;
      if (Math.abs(h - restHeight) < 24 && logoWrapRef.current && emptyComposerWrapRef.current) {
        lastNaturalLogoTop = logoWrapRef.current.getBoundingClientRect().top;
        restLogoTop = lastNaturalLogoTop;
        lastNaturalCompTop = emptyComposerWrapRef.current.getBoundingClientRect().top;
      }
    }, 360);

    const ro = new ResizeObserver(() => {
      if (window.innerWidth >= 768) {
        stage.style.paddingBottom = '';
        if (logoWrapRef.current) {
          logoWrapRef.current.style.transition = '';
          logoWrapRef.current.style.transform = '';
        }
        if (emptyComposerWrapRef.current) {
          emptyComposerWrapRef.current.style.transition = '';
          emptyComposerWrapRef.current.style.transform = '';
        }
        return;
      }

      const h = stage.clientHeight;
      const deltaH = h - lastHeight;
      if (Math.abs(deltaH) < 6) return;
      lastHeight = h;

      const logoEl = logoWrapRef.current;
      const compEl = emptyComposerWrapRef.current;
      if (!logoEl || !compEl) return;

      // Read visual positions BEFORE this resize from lastNaturalTop + current transform
      const logoMetrics = getComputedTransformMetrics(logoEl);
      const compMetrics = getComputedTransformMetrics(compEl);
      const prevLogoVisualTop = lastNaturalLogoTop + logoMetrics.translateY;
      const prevLogoScale = logoMetrics.scale;
      const prevCompVisualTop = lastNaturalCompTop + compMetrics.translateY;

      if (rafId !== null) window.cancelAnimationFrame(rafId);

      if (h >= restHeight - 20) {
        restHeight = Math.max(restHeight, h);
      }

      const drop = Math.max(0, restHeight - h);
      // Continuous 0..1 compression ratio (no sudden cliff threshold so Logo NEVER jumps up then drops down)
      const progress = Math.min(1, drop / 220);

      // Continuously tighten bottom clearance from 68px -> 8px synchronously
      stage.style.paddingBottom = `${Math.round(68 - 60 * progress)}px`;

      // Measure natural flexbox targets at the new height
      logoEl.style.transition = 'none';
      logoEl.style.transform = 'none';
      compEl.style.transition = 'none';
      compEl.style.transform = 'none';

      const naturalLogoRect = logoEl.getBoundingClientRect();
      const naturalCompRect = compEl.getBoundingClientRect();

      if (drop < 20) {
        restLogoTop = naturalLogoRect.top;
      }

      // Compute strictly monotonic 30%-damped Logo target (moves smoothly UP only, never overshoots)
      let targetLogoY = 0;
      let targetLogoScale = 1;
      if (drop > 16) {
        const naturalUpShift = Math.max(0, restLogoTop - naturalLogoRect.top);
        const dampedDownPush = naturalUpShift * 0.30;
        const maxSafePush = Math.max(0, naturalCompRect.top - naturalLogoRect.bottom - 14);
        const minTopClearance = Math.max(0, 68 - naturalLogoRect.top);
        targetLogoY = Math.round(
          Math.min(maxSafePush, Math.max(minTopClearance, dampedDownPush))
        );
        targetLogoScale = Number((1 - 0.06 * progress).toFixed(3));
      }

      const targetLogoTransform =
        targetLogoY !== 0 || targetLogoScale !== 1
          ? `translate3d(0, ${targetLogoY}px, 0) scale(${targetLogoScale})`
          : 'translate3d(0, 0, 0) scale(1)';

      lastNaturalLogoTop = naturalLogoRect.top;
      lastNaturalCompTop = naturalCompRect.top;

      if (deltaH < 0) {
        // KEYBOARD OPENING (shrinking):
        if (Math.abs(deltaH) > 70) {
          // Single-step keyboard open: crisp upward spring on BOTH Composer (capped cleanly for zero ghosting) & Logo
          const rawCompInvert = Math.max(0, prevCompVisualTop - naturalCompRect.top);
          const cappedCompInvert = Math.min(56, rawCompInvert > 0 ? rawCompInvert : 56);
          compEl.style.transform = `translate3d(0, ${cappedCompInvert}px, 0)`;

          const shouldGlideLogo = prevLogoVisualTop > naturalLogoRect.top + targetLogoY;
          if (shouldGlideLogo) {
            const invertLogoY = prevLogoVisualTop - naturalLogoRect.top;
            logoEl.style.transform = `translate3d(0, ${invertLogoY}px, 0) scale(${prevLogoScale})`;
          } else {
            logoEl.style.transform = targetLogoTransform;
          }
          void compEl.offsetHeight;

          rafId = window.requestAnimationFrame(() => {
            rafId = null;
            compEl.style.transition = 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)';
            compEl.style.transform = 'translate3d(0, 0, 0)';
            if (shouldGlideLogo) {
              logoEl.style.transition = 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)';
              logoEl.style.transform = targetLogoTransform;
            }
          });
        } else {
          // Multi-frame smooth Android IME animation: track keyboard 1:1 monotonically with zero bounce or ghosting
          compEl.style.transition = 'none';
          compEl.style.transform = 'translate3d(0, 0, 0)';
          logoEl.style.transition = 'none';
          logoEl.style.transform = targetLogoTransform;
        }
      } else if (deltaH > 70) {
        // KEYBOARD CLOSING (expanding back in one jump): silky TRUE FLIP spring glide back down
        const invertLogoY = prevLogoVisualTop - naturalLogoRect.top;
        const invertCompY = prevCompVisualTop - naturalCompRect.top;

        logoEl.style.transform = `translate3d(0, ${invertLogoY}px, 0) scale(${prevLogoScale})`;
        compEl.style.transform = `translate3d(0, ${invertCompY}px, 0)`;
        void logoEl.offsetHeight;

        rafId = window.requestAnimationFrame(() => {
          rafId = null;
          logoEl.style.transition = 'transform 360ms cubic-bezier(0.22, 1, 0.36, 1)';
          logoEl.style.transform = targetLogoTransform;

          compEl.style.transition = 'transform 360ms cubic-bezier(0.22, 1, 0.36, 1)';
          compEl.style.transform = 'translate3d(0, 0, 0)';
        });
      } else {
        // Small gradual expansion frame: track smoothly without lag
        logoEl.style.transition = 'none';
        logoEl.style.transform = targetLogoTransform;
        compEl.style.transition = 'none';
        compEl.style.transform = 'translate3d(0, 0, 0)';
      }
    });

    ro.observe(stage);
    return () => {
      window.clearTimeout(settleTimer);
      ro.disconnect();
      stage.style.paddingBottom = '';
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [isEmptyState]);

  useMobileComposerLift({
    stageRef: activeStageRef,
    targetRef: activeComposerWrapRef,
    paddingRef: activeComposerWrapRef,
    enabled: !isEmptyState,
  });

  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);
  const dueCards = useMemo(() => {
    const now = Date.now();
    const dismissedSet = new Set(dismissedReviewIds);
    return reviewCards.filter((c) => isCardDue(c, now) && !dismissedSet.has(c.id));
  }, [reviewCards, dismissedReviewIds]);

  const activeReviewCard = activeReviewId
    ? reviewCards.find((c) => c.id === activeReviewId) ?? null
    : null;

  useEffect(() => {
    if (messages.length > 0 || isRouting) {
      bottomRef.current?.scrollIntoView({ behavior: streamingReply ? 'auto' : 'smooth' });
    }
  }, [messages.length, isRouting, streamingReply]);

  const closeReviewDrawer = (afterClose?: () => void) => {
    if (!activeReviewId || isClosingDrawer) return;
    setIsClosingDrawer(true);
    if (closeDrawerTimerRef.current !== null) {
      window.clearTimeout(closeDrawerTimerRef.current);
    }
    closeDrawerTimerRef.current = window.setTimeout(() => {
      closeDrawerTimerRef.current = null;
      setActiveReviewId(null);
      setIsClosingDrawer(false);
      afterClose?.();
    }, 240);
  };

  useEffect(() => {
    return () => {
      if (closeDrawerTimerRef.current !== null) {
        window.clearTimeout(closeDrawerTimerRef.current);
      }
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (saveFeedbackTimerRef.current !== null) {
        window.clearTimeout(saveFeedbackTimerRef.current);
      }
      voiceCtrlRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (editingMsgId && !messages.some((m) => m.id === editingMsgId)) {
      setEditingMsgId(null);
      setEditingDraft('');
    }
  }, [messages, editingMsgId]);

  useEffect(() => {
    if (!saveMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (saveMenuRef.current && !saveMenuRef.current.contains(e.target as Node)) {
        setSaveMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSaveMenu(null);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [saveMenu]);

  const deriveTitleFromMessage = (prevUserContent: string, assistantContent: string): string => {
    const source = prevUserContent.trim() || assistantContent.trim();
    const firstLine =
      source
        .split('\n')
        .map((l) => stripMathMarkers(l.replace(/^#{1,4}\s+/, '').replace(/^[-*+]\s+/, '').replace(/\*\*/g, '')))
        .find((l) => l.length > 0) ?? '';
    return firstLine.slice(0, 32) || (lang === 'en' ? 'Chat Note' : '对话摘记');
  };

  const executeSaveMessage = async (
    course: Course,
    msg: HomeChatMessage,
    prevUserContent: string,
    kind: 'note' | 'review'
  ) => {
    setSaveMenu(null);
    if (kind === 'note') {
      await onSaveMessageAsNote({
        courseId: course.id,
        title: deriveTitleFromMessage(prevUserContent, msg.content),
        content: msg.content,
      });
    } else {
      const promptBase =
        prevUserContent.trim() || deriveTitleFromMessage('', msg.content);
      await onSaveMessageAsReview({
        courseId: course.id,
        frontPrompt: promptBase.slice(0, 200),
        backReference: msg.content,
      });
    }
    const label =
      kind === 'note'
        ? t.chatSavedNoteToast(course.name)
        : t.chatSavedReviewToast(course.name);
    setSaveFeedback({ msgId: msg.id, kind, label });
    if (saveFeedbackTimerRef.current !== null) window.clearTimeout(saveFeedbackTimerRef.current);
    saveFeedbackTimerRef.current = window.setTimeout(() => {
      saveFeedbackTimerRef.current = null;
      setSaveFeedback((prev) =>
        prev && prev.msgId === msg.id && prev.kind === kind ? null : prev
      );
    }, 1800);
  };

  const handleSaveButtonClick = (
    msg: HomeChatMessage,
    prevUserContent: string,
    kind: 'note' | 'review'
  ) => {
    if (courses.length === 0) return;
    if (courses.length === 1) {
      void executeSaveMessage(courses[0], msg, prevUserContent, kind);
      return;
    }
    setSaveMenu((prev) =>
      prev && prev.msgId === msg.id && prev.kind === kind ? null : { msgId: msg.id, kind }
    );
  };

  useEffect(() => {
    if (!profileMenuOpen && !plusMenuOpen && !mentionOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (profileMenuOpen && profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
      if (plusMenuOpen && plusMenuRef.current && !plusMenuRef.current.contains(e.target as Node)) {
        setPlusMenuOpen(false);
        setStyleSubmenuOpen(false);
      }
      if (mentionOpen && mentionMenuRef.current && !mentionMenuRef.current.contains(e.target as Node)) {
        setMentionOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProfileMenuOpen(false);
        setPlusMenuOpen(false);
        setStyleSubmenuOpen(false);
        setMentionOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [profileMenuOpen, plusMenuOpen, mentionOpen]);

  const mentionCandidates = useMemo<HomeExplicitContextRef[]>(() => {
    const q = mentionQuery.trim().toLowerCase();
    const courseRefs: HomeExplicitContextRef[] = courses
      .filter((c) => !q || c.name.toLowerCase().includes(q))
      .slice(0, 6)
      .map((c) => ({ kind: 'course', id: c.id, label: c.name }));
    const docRefs: HomeExplicitContextRef[] = documents
      .filter((d) => d.sessionId === '' && (!q || d.fileName.toLowerCase().includes(q)))
      .slice(0, 8)
      .map((d) => ({ kind: 'document', id: d.id, label: d.fileName, courseId: d.courseId }));
    return [...courseRefs, ...docRefs];
  }, [courses, documents, mentionQuery]);

  const selectMentionCandidate = (item: HomeExplicitContextRef) => {
    setContextRefs((prev) =>
      prev.some((r) => r.kind === item.kind && r.id === item.id) ? prev : [...prev, item]
    );
    setDraft((prev) => prev.replace(/(^|\s)@([^\s@]*)$/, '$1'));
    setMentionOpen(false);
    setPlusMenuOpen(false);
    setStyleSubmenuOpen(false);
    setMentionQuery('');
    setMentionIndex(0);
  };

  const activeSearchQuery = chatSearchOpen ? chatSearchQuery.trim() : '';

  const applyActiveSearchMark = (idx: number, shouldScroll: boolean) => {
    const marks = chatSearchMarksRef.current;
    for (const el of marks) {
      el.classList.remove('gf-search-mark-active');
    }
    if (marks.length === 0) return;
    const clamped = ((idx % marks.length) + marks.length) % marks.length;
    const active = marks[clamped];
    if (!active) return;
    active.classList.add('gf-search-mark-active');
    if (shouldScroll) {
      active.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    }
  };

  useEffect(() => {
    if (!activeSearchQuery) {
      chatSearchMarksRef.current = [];
      setChatSearchHitCount(0);
      setChatSearchIndex(0);
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      const marks = Array.from(
        messagesContainerRef.current?.querySelectorAll<HTMLElement>('mark[data-gf-search-hit="true"]') ??
          []
      );
      chatSearchMarksRef.current = marks;
      setChatSearchHitCount(marks.length);
      setChatSearchIndex(0);
      if (marks.length > 0) {
        applyActiveSearchMark(0, true);
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeSearchQuery, messages]);

  const jumpToChatMatch = (nextIdx: number) => {
    const total = chatSearchMarksRef.current.length;
    if (total === 0) return;
    const wrapped = (nextIdx + total) % total;
    setChatSearchIndex(wrapped);
    applyActiveSearchMark(wrapped, true);
  };

  const handleExportCurrentChatMd = () => {
    if (messages.length === 0) return;
    const title = activeConversationTitle || messages[0]?.content.slice(0, 24) || 'ge-fera-chat';
    const md = exportConversationToMarkdown(
      {
        title,
        messages,
        createdAt: messages[0]?.timestamp ?? Date.now(),
        updatedAt: messages[messages.length - 1]?.timestamp ?? Date.now(),
      },
      lang
    );
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 48)}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    if (messages.length === 0) {
      setChatSearchOpen(false);
      setChatSearchQuery('');
    }
  }, [messages.length]);

  useEffect(() => {
    const onBack = (e: Event) => {
      if (chatSearchOpen) {
        e.preventDefault();
        setChatSearchOpen(false);
        setChatSearchQuery('');
      } else if (mentionOpen) {
        e.preventDefault();
        setMentionOpen(false);
      } else if (plusMenuOpen) {
        e.preventDefault();
        setPlusMenuOpen(false);
        setStyleSubmenuOpen(false);
      }
    };
    window.addEventListener('gf-android-back', onBack);
    return () => window.removeEventListener('gf-android-back', onBack);
  }, [chatSearchOpen, mentionOpen, plusMenuOpen]);

  const styleLabels: Record<HomeAnswerStyle, string> = {
    default: t.homeStyleDefault,
    rigorous: t.homeStyleRigorous,
    feynman: t.homeStyleFeynman,
    exam_prep: t.homeStyleExamPrep,
  };

  const handleCopyMessage = async (msgId: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = content;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        return;
      }
    }
    setCopiedMsgId(msgId);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      setCopiedMsgId((prev) => (prev === msgId ? null : prev));
    }, 1600);
  };

  useEffect(() => {
    if (!activeReviewId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeReviewDrawer();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeReviewId, isClosingDrawer]);

  const handleStageFiles = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    if (arr.length === 0) return;
    setIsParsing(true);
    setFileErr(null);
    const parsed: ParsedDocumentWithBinary[] = [];
    const imgs: StagedHomeImage[] = [];
    const errors: string[] = [];
    for (const f of arr) {
      try {
        if (isSupportedImageFile(f)) {
          const dataUrl = await compressImageToDataUrl(f);
          imgs.push({
            id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            fileName: f.name,
            dataUrl,
          });
        } else {
          parsed.push(await parseUploadedFileWithBinary(f));
        }
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
      }
    }
    if (parsed.length > 0) {
      setStagedFiles((prev) => [...prev, ...parsed]);
    }
    if (imgs.length > 0) {
      setStagedImages((prev) => [...prev, ...imgs]);
    }
    if (errors.length > 0) {
      setFileErr(errors.join('; '));
    }
    setIsParsing(false);
  };

  const toggleVoice = () => {
    if (isListening) {
      voiceCtrlRef.current?.stop();
      voiceCtrlRef.current = null;
      setIsListening(false);
      setInterimVoice('');
      return;
    }
    setFileErr(null);
    const ctrl = startVoiceDictation({
      lang,
      onFinalSegment: (seg) => {
        setDraft((prev) => (prev.trim() ? `${prev.trim()} ${seg}` : seg));
      },
      onInterim: (interim) => setInterimVoice(interim),
      onEnd: () => {
        setIsListening(false);
        setInterimVoice('');
        voiceCtrlRef.current = null;
      },
      onError: (msg) => {
        setFileErr(msg);
        setIsListening(false);
        setInterimVoice('');
        voiceCtrlRef.current = null;
      },
    });
    if (ctrl) {
      voiceCtrlRef.current = ctrl;
      setIsListening(true);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isListening) {
      voiceCtrlRef.current?.stop();
      voiceCtrlRef.current = null;
      setIsListening(false);
      setInterimVoice('');
    }
    const text = draft.trim();
    if ((!text && stagedFiles.length === 0 && stagedImages.length === 0) || isRouting || isParsing) {
      return;
    }
    const filesToSend = stagedFiles;
    const imagesToSend = stagedImages.map((img) => ({
      fileName: img.fileName,
      dataUrl: img.dataUrl,
    }));
    setDraft('');
    setStagedFiles([]);
    setStagedImages([]);
    setMentionOpen(false);
    setPlusMenuOpen(false);
    setStyleSubmenuOpen(false);
    setMentionQuery('');
    setFileErr(null);
    await onSend(text, filesToSend, imagesToSend, {
      webSearch: webSearchEnabled,
      contextRefs: contextRefs.length > 0 ? contextRefs : undefined,
      answerStyle: answerStyle !== 'default' ? answerStyle : undefined,
    });
  };

  const toggleWebSearch = () => {
    setWebSearchEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('gf_home_web_search', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const openReviewDrawer = (cardId: string) => {
    if (closeDrawerTimerRef.current !== null) {
      window.clearTimeout(closeDrawerTimerRef.current);
      closeDrawerTimerRef.current = null;
    }
    setIsClosingDrawer(false);
    setActiveReviewId(cardId);
    setAnswerRevealed(false);
  };

  const dismissReviewItem = (cardId: string) => {
    onDismissReviewCard(cardId);
    if (activeReviewId === cardId) {
      closeReviewDrawer();
    }
  };

  const renderDueWhisper = (maxLines: number) => {
    if (dueCards.length === 0) return null;
    const shown = dueCards.slice(0, maxLines);

    return (
      <div className="hidden md:block mt-3 w-full max-w-[640px] space-y-0.5 px-2">
        {shown.map((card, idx) => {
          const courseName = courseMap.get(card.courseId)?.name.split('·')[0].trim();
          return (
            <div
              key={card.id}
              className="group flex items-center gap-1 rounded-lg px-1.5 py-0.5 transition-colors hover:bg-[#efeae4]/75"
            >
              <button
                type="button"
                onClick={() => openReviewDrawer(card.id)}
                className="flex min-w-0 flex-1 items-center gap-2 py-0.5 text-left text-xs text-[#78716c] transition-colors group-hover:text-[#1c1917] cursor-pointer"
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-600/75" />
                {courseName && (
                  <span className="shrink-0 text-[11px] text-[#9b938b]">[{courseName}]</span>
                )}
                <span className="min-w-0 flex-1 truncate">{stripMathMarkers(card.frontPrompt)}</span>
                {idx === shown.length - 1 && dueCards.length > shown.length && (
                  <span className="shrink-0 font-mono text-[10.5px] text-[#a8a29e]">
                    +{dueCards.length - shown.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  dismissReviewItem(card.id);
                }}
                title={t.homeDismissReview}
                aria-label={t.homeDismissReview}
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[#9b938b] opacity-0 transition-all duration-150 group-hover:opacity-100 focus:opacity-100 hover:bg-[#e5ded6] hover:text-[#1c1917] cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          );
        })}
      </div>
    );
  };

  const renderRightReviewDrawer = () => {
    if (!activeReviewCard) return null;
    const course = courseMap.get(activeReviewCard.courseId);

    return (
      <>
        <div
          onClick={() => closeReviewDrawer()}
          className={`fixed inset-0 z-40 bg-[#1c1917]/18 backdrop-blur-[1px] ${
            isClosingDrawer ? 'animate-gf-backdrop-out pointer-events-none' : 'animate-ea-fade-in'
          }`}
        />
        <aside
          role="dialog"
          aria-label={t.reviewDrawerTitle}
          className={`fixed inset-y-0 right-0 z-50 flex w-full max-w-[400px] flex-col border-l border-[#e7e0d9] bg-[#faf6f2] shadow-2xl ${
            isClosingDrawer
              ? 'animate-gf-drawer-out-right pointer-events-none'
              : 'animate-gf-drawer-right'
          }`}
        >
          <div className="flex shrink-0 items-center justify-between border-b border-[#e7e0d9] bg-white/85 px-5 py-3.5">
            <div className="flex min-w-0 items-center gap-2">
              {course && (
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: course.accentColor }}
                />
              )}
              <span className="truncate text-xs font-semibold text-[#1c1917]">
                {course?.name || t.reviewDrawerTitle}
              </span>
            </div>
            <button
              type="button"
              onClick={() => closeReviewDrawer()}
              className="rounded-lg p-1 text-[#78716c] transition-colors hover:bg-[#f3eeea] hover:text-[#1c1917] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 space-y-4">
            <div className="rounded-2xl border border-[#e7e0d9] bg-white p-4 copilot-card-shadow">
              <RichStudyText
                content={activeReviewCard.frontPrompt}
                compact
                className="text-[14px] font-medium leading-relaxed text-[#1c1917]"
              />
            </div>

            {!answerRevealed ? (
              <button
                type="button"
                onClick={() => setAnswerRevealed(true)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1c1917] px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[#332e2b] cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5" />
                {t.reviewShowAnswer}
              </button>
            ) : (
              <div className="animate-ea-fade-up space-y-3">
                <div className="rounded-2xl border border-[#e7e0d9] bg-white p-4 copilot-card-shadow space-y-2.5">
                  <RichStudyText
                    content={activeReviewCard.backReference}
                    compact
                    className="text-[13px] leading-relaxed text-[#3f3a36]"
                  />
                  {activeReviewCard.sourceLocation && (
                    <div className="flex items-center gap-1.5 border-t border-[#f0eae4] pt-2 text-[11px] text-[#9b938b]">
                      <FileText className="h-3 w-3 shrink-0" />
                      <span className="truncate">{activeReviewCard.sourceLocation}</span>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      {
                        q: 1,
                        label: t.reviewAgain,
                        cls: 'bg-rose-50 text-rose-700 hover:bg-rose-100',
                      },
                      {
                        q: 4,
                        label: t.reviewGood,
                        cls: 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100',
                      },
                      {
                        q: 5,
                        label: t.reviewEasy,
                        cls: 'bg-[#1c1917] text-white hover:bg-[#332e2b]',
                      },
                    ] as const
                  ).map((b) => (
                    <button
                      key={b.q}
                      type="button"
                      onClick={() => {
                        const cardId = activeReviewCard.id;
                        closeReviewDrawer(() => {
                          void onGradeReviewCard(cardId, b.q);
                        });
                      }}
                      className={`rounded-xl py-2 text-xs font-medium transition-colors cursor-pointer ${b.cls}`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="shrink-0 border-t border-[#e7e0d9] bg-white/85 px-5 py-3">
            <button
              type="button"
              onClick={() => {
                const target = activeReviewCard;
                closeReviewDrawer(() => {
                  onReviewWithApprentice(target.courseId, target.frontPrompt);
                });
              }}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#e7e0d9] bg-white px-4 py-2 text-xs font-medium text-[#1c1917] transition-colors hover:border-[#1c1917] cursor-pointer"
            >
              <Brain className="h-3.5 w-3.5 text-amber-700" />
              {t.reviewTeachApprentice}
            </button>
          </div>
        </aside>
      </>
    );
  };

  const renderComposer = (centered: boolean) => (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className={`w-full rounded-[22px] bg-white px-3.5 pt-2.5 pb-2 copilot-composer-shadow ${
        centered ? 'max-w-[640px]' : 'max-w-[720px]'
      }`}
    >
      {fileErr && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] text-rose-700">
          <span>{fileErr}</span>
          <button
            type="button"
            onClick={() => setFileErr(null)}
            className="rounded p-0.5 hover:bg-rose-100 cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {(stagedFiles.length > 0 || stagedImages.length > 0 || contextRefs.length > 0 || answerStyle !== 'default') && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {answerStyle !== 'default' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#1c1917] px-2.5 py-0.5 text-[11px] font-medium text-white">
              <Sparkles className="h-3 w-3 shrink-0 text-amber-300" />
              <span>{styleLabels[answerStyle]}</span>
              <button
                type="button"
                onClick={() => setAnswerStyle('default')}
                className="rounded-full p-0.5 opacity-75 hover:opacity-100 cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}
          {contextRefs.map((ref) => (
            <span
              key={`${ref.kind}_${ref.id}`}
              className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50/80 px-2.5 py-0.5 text-[11px] font-medium text-amber-900"
            >
              <AtSign className="h-3 w-3 shrink-0 text-amber-700" />
              <span className="max-w-[160px] truncate">{ref.label}</span>
              <button
                type="button"
                onClick={() =>
                  setContextRefs((prev) =>
                    prev.filter((r) => !(r.kind === ref.kind && r.id === ref.id))
                  )
                }
                className="rounded-full p-0.5 text-amber-700/70 hover:bg-amber-100 hover:text-amber-900 cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          {stagedImages.map((img, idx) => (
            <span
              key={img.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e0d9] bg-[#faf6f2] py-0.5 pr-2 pl-1 text-[11px] font-medium text-[#1c1917]"
            >
              <button
                type="button"
                onClick={() => setImagePreview({ images: stagedImages, initialIndex: idx })}
                title={t.imagePreviewTitle}
                className="inline-flex min-w-0 items-center gap-1.5 cursor-zoom-in"
              >
                <img
                  src={img.dataUrl}
                  alt={img.fileName}
                  className="h-5 w-5 rounded-full object-cover"
                />
                <span className="max-w-[140px] truncate">{img.fileName}</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setStagedImages((prev) => prev.filter((x) => x.id !== img.id));
                }}
                className="rounded-full p-0.5 text-[#9b938b] hover:bg-[#e8e1da] hover:text-[#1c1917] cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          {stagedFiles.map((item) => (
            <span
              key={item.draft.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e0d9] bg-[#faf6f2] px-2.5 py-1 text-[11px] font-medium text-[#1c1917]"
            >
              <FileText className="h-3 w-3 text-[#78716c]" />
              <span className="max-w-[180px] truncate">{item.draft.fileName}</span>
              <button
                type="button"
                onClick={() =>
                  setStagedFiles((prev) => prev.filter((f) => f.draft.id !== item.draft.id))
                }
                className="rounded-full p-0.5 text-[#9b938b] hover:bg-[#e8e1da] hover:text-[#1c1917] cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {isListening && interimVoice && (
        <div className="mb-1 px-1 text-xs italic text-[#9b938b]">{interimVoice}</div>
      )}

      <div className="relative">
        {mentionOpen && (
          <div
            ref={mentionMenuRef}
            className="animate-ea-fade-up absolute bottom-full left-0 z-40 mb-2 max-h-[240px] w-[260px] max-w-[85vw] overflow-y-auto rounded-2xl border border-[#e7e0d9] bg-white py-1.5 shadow-xl"
          >
            {mentionCandidates.length === 0 ? (
              <div className="px-3 py-3 text-center text-xs text-[#9b938b]">
                {t.homeMentionEmpty}
              </div>
            ) : (
              mentionCandidates.map((cand, idx) => {
                const active = idx === mentionIndex;
                return (
                  <button
                    key={`${cand.kind}_${cand.id}`}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      selectMentionCandidate(cand);
                    }}
                    className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#f5f0eb] text-[#1c1917] font-medium'
                        : 'text-[#44403c] hover:bg-[#faf6f2]'
                    }`}
                  >
                    {cand.kind === 'course' ? (
                      <FolderKanban className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                    ) : (
                      <FileText className="h-3.5 w-3.5 shrink-0 text-[#78716c]" />
                    )}
                    <span className="min-w-0 flex-1 truncate">{cand.label}</span>
                    <span className="shrink-0 text-[10px] text-[#9b938b]">
                      {cand.kind === 'course' ? t.homeMentionCourses : t.homeMentionDocs}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        )}
        <textarea
          value={draft}
          onChange={(e) => {
            const val = e.target.value;
            setDraft(val);
            const m = /(?:^|\s)@([^\s@]*)$/.exec(val);
            if (m) {
              setMentionQuery(m[1]);
              setMentionIndex(0);
              setMentionOpen(true);
            } else if (mentionOpen) {
              setMentionOpen(false);
            }
          }}
          onPaste={(e) => {
            const imgs = extractClipboardImages(e.clipboardData);
            if (imgs.length > 0) {
              e.preventDefault();
              void handleStageFiles(imgs);
            }
          }}
          onKeyDown={(e) => {
            if (mentionOpen) {
              if (e.key === 'Escape') {
                e.preventDefault();
                setMentionOpen(false);
                return;
              }
              if (e.key === 'ArrowDown' && mentionCandidates.length > 0) {
                e.preventDefault();
                setMentionIndex((i) => (i + 1) % mentionCandidates.length);
                return;
              }
              if (e.key === 'ArrowUp' && mentionCandidates.length > 0) {
                e.preventDefault();
                setMentionIndex(
                  (i) => (i - 1 + mentionCandidates.length) % mentionCandidates.length
                );
                return;
              }
              if ((e.key === 'Enter' || e.key === 'Tab') && mentionCandidates[mentionIndex]) {
                e.preventDefault();
                selectMentionCandidate(mentionCandidates[mentionIndex]);
                return;
              }
            }
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void handleSubmit();
            }
          }}
          placeholder={t.homePlaceholder}
          rows={centered ? 2 : 1}
          disabled={isRouting}
          className="w-full max-h-[44px] resize-none bg-transparent px-1 text-[14.5px] leading-[1.35] text-[#1c1917] placeholder:text-[#9b938b] focus:outline-none disabled:opacity-60"
        />
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={`${ACCEPTED_DOCUMENT_EXTENSIONS},${ACCEPTED_IMAGE_EXTENSIONS}`}
            onChange={(e) => {
              if (e.target.files) void handleStageFiles(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />

          <div ref={plusMenuRef} className="relative">
            <button
              type="button"
              disabled={isParsing || isRouting}
              onClick={() => {
                setMentionOpen(false);
                setStyleSubmenuOpen(false);
                setPlusMenuOpen((v) => !v);
              }}
              title={t.homePlusTitle}
              aria-label={t.homePlusTitle}
              aria-expanded={plusMenuOpen}
              className={`flex h-7 w-7 items-center justify-center rounded-full border transition-all active:scale-95 disabled:opacity-50 cursor-pointer ${
                plusMenuOpen
                  ? 'border-[#1c1917] bg-[#1c1917] text-white'
                  : 'border-[#e7e0d9] bg-white text-[#44403c] hover:bg-[#f5f0eb] hover:text-[#1c1917]'
              }`}
            >
              {isParsing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus
                  className={`h-3.5 w-3.5 transition-transform duration-200 ${
                    plusMenuOpen ? 'rotate-45' : ''
                  }`}
                />
              )}
            </button>

            {plusMenuOpen && (
              <div className="animate-ea-fade-up absolute bottom-full left-0 z-40 mb-2 w-[216px] max-w-[85vw] rounded-2xl border border-[#e7e0d9] bg-white py-1.5 shadow-xl">
                <div
                  className="relative"
                  onMouseEnter={(e) => {
                    if (e.currentTarget.ownerDocument.defaultView?.matchMedia('(hover: hover) and (pointer: fine)').matches) {
                      setStyleSubmenuOpen(true);
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (e.currentTarget.ownerDocument.defaultView?.matchMedia('(hover: hover) and (pointer: fine)').matches) {
                      setStyleSubmenuOpen(false);
                    }
                  }}
                >
                  <button
                    type="button"
                    aria-expanded={styleSubmenuOpen}
                    onClick={() => setStyleSubmenuOpen((v) => !v)}
                    className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[#1c1917] transition-colors hover:bg-[#f5f0eb] cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#57534e]" />
                    <span className="min-w-0 flex-1 truncate">{t.homeStyleTitle}</span>
                    {answerStyle !== 'default' && (
                      <span className="shrink-0 text-[11px] font-normal text-[#78716c]">
                        {styleLabels[answerStyle]}
                      </span>
                    )}
                    <ChevronRight
                      className={`h-3.5 w-3.5 shrink-0 text-[#9b938b] transition-transform duration-150 ${
                        styleSubmenuOpen ? 'rotate-90 sm:rotate-0' : ''
                      }`}
                    />
                  </button>

                  {styleSubmenuOpen && (
                    <div className="sm:absolute sm:-top-1.5 sm:left-full sm:z-50">
                      <div className="mx-1.5 mt-0.5 mb-1 overflow-hidden rounded-xl border border-[#efeae4] bg-[#fcfaf7] py-1 sm:m-0 sm:w-[152px] sm:border-[#e7e0d9] sm:bg-white sm:shadow-xl">
                        {(['default', 'rigorous', 'feynman', 'exam_prep'] as const).map((st) => {
                          const selected = answerStyle === st;
                          return (
                            <button
                              key={st}
                              type="button"
                              onClick={() => {
                                setAnswerStyle(st);
                                setStyleSubmenuOpen(false);
                                setPlusMenuOpen(false);
                              }}
                              className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                                selected
                                  ? 'bg-[#f5f0eb] font-medium text-[#1c1917]'
                                  : 'text-[#57534e] hover:bg-[#f5f0eb] hover:text-[#1c1917]'
                              }`}
                            >
                              <span>{styleLabels[st]}</span>
                              {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[#1c1917]" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <div className="my-1.5 h-px bg-[#efeae4]" />

                <button
                  type="button"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    setStyleSubmenuOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[#1c1917] transition-colors hover:bg-[#f5f0eb] cursor-pointer"
                >
                  <Paperclip className="h-3.5 w-3.5 shrink-0 text-[#57534e]" />
                  <span>{t.homeAttachTitle}</span>
                </button>

                {(courses.length > 0 || documents.some((d) => d.sessionId === '')) && (
                  <button
                    type="button"
                    onClick={() => {
                      setPlusMenuOpen(false);
                      setStyleSubmenuOpen(false);
                      setMentionQuery('');
                      setMentionIndex(0);
                      setMentionOpen(true);
                    }}
                    className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[#1c1917] transition-colors hover:bg-[#f5f0eb] cursor-pointer"
                  >
                    <AtSign className="h-3.5 w-3.5 shrink-0 text-[#57534e]" />
                    <span className="min-w-0 flex-1 truncate">{t.homeMentionTitle}</span>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#9b938b]" />
                  </button>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={isRouting}
            onClick={toggleWebSearch}
            title={t.homeWebSearchTitle}
            aria-label={t.homeWebSearchTitle}
            aria-pressed={webSearchEnabled}
            className={`flex h-7 w-7 items-center justify-center rounded-full border transition-all active:scale-95 disabled:opacity-50 cursor-pointer ${
              webSearchEnabled
                ? 'border-teal-600/35 bg-teal-50 text-teal-800'
                : 'border-[#e7e0d9] bg-white text-[#44403c] hover:bg-[#f5f0eb] hover:text-[#1c1917]'
            }`}
          >
            <Globe className="h-3.5 w-3.5 shrink-0" />
          </button>

          {isLiveMode && apiProfiles && apiProfiles.length > 1 && onSwitchApiProfile && (() => {
            const activeProf =
              apiProfiles.find((p) => p.id === activeApiProfileId) ?? apiProfiles[0];
            return (
              <div ref={profileMenuRef} className="relative">
                <button
                  type="button"
                  disabled={isRouting}
                  onClick={() => setProfileMenuOpen((v) => !v)}
                  title={t.homeSwitchProfileTitle}
                  className="inline-flex h-7 max-w-[130px] items-center gap-1 rounded-full border border-[#e7e0d9] bg-white px-2.5 text-[11.5px] font-medium text-[#44403c] transition-all hover:border-[#cfc6bd] hover:text-[#1c1917] active:scale-95 disabled:opacity-50 cursor-pointer"
                >
                  <span className="truncate">{activeProf.name || activeProf.model}</span>
                  <ChevronDown className="h-3 w-3 shrink-0 opacity-70" />
                </button>
                {profileMenuOpen && (
                  <div className="animate-ea-fade-up absolute bottom-full left-0 z-30 mb-1.5 min-w-[168px] overflow-hidden rounded-xl border border-[#e7e0d9] bg-white py-1 shadow-lg">
                    {apiProfiles.map((prof) => {
                      const isActive = prof.id === activeProf.id;
                      return (
                        <button
                          key={prof.id}
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            void onSwitchApiProfile(prof.id);
                          }}
                          className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-[#f5f0eb] font-medium text-[#1c1917]'
                              : 'text-[#57534e] hover:bg-[#faf6f2] hover:text-[#1c1917]'
                          }`}
                        >
                          <span className="truncate">{prof.name || prof.model}</span>
                          {isActive && <Check className="h-3.5 w-3.5 shrink-0 text-[#1c1917]" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={isRouting}
            onClick={toggleVoice}
            title={isListening ? t.voiceStopTitle : t.voiceStartTitle}
            className={`flex h-7 w-7 items-center justify-center rounded-full border transition-all active:scale-95 disabled:opacity-50 cursor-pointer ${
              isListening
                ? 'border-rose-500 bg-rose-50 text-rose-600 animate-pulse'
                : 'border-[#e7e0d9] bg-white text-[#44403c] hover:bg-[#f5f0eb] hover:text-[#1c1917]'
            }`}
          >
            {isListening ? <Square className="h-3 w-3 fill-current" /> : <Mic className="h-3.5 w-3.5" />}
          </button>

          {isRouting ? (
            <button
              type="button"
              onClick={onStop}
              title={t.chatStop}
              aria-label={t.chatStop}
              className="flex h-7 w-7 items-center justify-center rounded-full bg-[#1c1917] text-white transition-all hover:bg-[#332e2b] active:scale-90 cursor-pointer"
            >
              <Square className="h-2.5 w-2.5 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={
                (!draft.trim() && stagedFiles.length === 0 && stagedImages.length === 0) ||
                isParsing
              }
              className="flex h-7 w-7 items-center justify-center rounded-full bg-[#1c1917] text-white transition-all hover:bg-[#332e2b] active:scale-90 disabled:cursor-not-allowed disabled:bg-[#e7e0d9] disabled:text-[#a8a29e] cursor-pointer"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </form>
  );

  const dragHandlers = {
    onDragOver: (e: React.DragEvent) => {
      if (e.dataTransfer.types.includes('Files')) {
        e.preventDefault();
        setIsDragging(true);
      }
    },
    onDragLeave: (e: React.DragEvent) => {
      if (e.currentTarget === e.target) setIsDragging(false);
    },
    onDrop: (e: React.DragEvent) => {
      if (!e.dataTransfer.files?.length) return;
      e.preventDefault();
      setIsDragging(false);
      void handleStageFiles(e.dataTransfer.files);
    },
  };

  const renderImagePreviewModal = () =>
    imagePreview ? (
      <ImagePreviewModal
        images={imagePreview.images}
        initialIndex={imagePreview.initialIndex}
        onClose={() => setImagePreview(null)}
      />
    ) : null;

  if (isEmptyState) {
    return (
      <div
        ref={emptyStageRef}
        {...dragHandlers}
        className="relative flex min-h-0 flex-1 flex-col items-center justify-between overflow-hidden px-4 pt-4 pb-[68px] md:justify-center md:overflow-y-auto md:px-5 md:py-8"
      >
        {isDragging && (
          <div className="pointer-events-none absolute inset-3 z-30 flex items-center justify-center rounded-3xl border-2 border-dashed border-[#1c1917] bg-[#faf6f2]/90 backdrop-blur-xs">
            <span className="inline-flex items-center gap-2 rounded-full bg-[#1c1917] px-4 py-2 text-xs font-medium text-white">
              <FileText className="h-3.5 w-3.5" />
              {t.homeDropOverlay}
            </span>
          </div>
        )}

        <div className="animate-ea-fade-up flex w-full max-w-[680px] flex-1 flex-col items-center justify-between md:flex-none md:justify-center">
          <div ref={logoWrapRef} className="my-auto will-change-transform md:my-0 md:mb-7">
            <GeFeraWordmark size="hero" />
          </div>
          <div ref={emptyComposerWrapRef} className="flex w-full flex-col items-center will-change-transform">
            {renderComposer(true)}
            {renderDueWhisper(2)}
          </div>
        </div>

        {renderRightReviewDrawer()}
        {renderImagePreviewModal()}
      </div>
    );
  }

  return (
    <div
      ref={activeStageRef}
      {...dragHandlers}
      className="relative flex min-h-0 min-w-0 w-full flex-1 flex-col overflow-hidden"
    >
      {isDragging && (
        <div className="pointer-events-none absolute inset-3 z-30 flex items-center justify-center rounded-3xl border-2 border-dashed border-[#1c1917] bg-[#faf6f2]/90 backdrop-blur-xs">
          <span className="inline-flex items-center gap-2 rounded-full bg-[#1c1917] px-4 py-2 text-xs font-medium text-white">
            <FileText className="h-3.5 w-3.5" />
            {t.homeDropOverlay}
          </span>
        </div>
      )}

      <div className="hidden shrink-0 items-center justify-between px-5 pt-3 pb-1 md:flex">
        <button
          type="button"
          onClick={() => void onClearMessages()}
          title={t.homeNewChat}
          className="cursor-pointer transition-opacity hover:opacity-80"
        >
          <GeFeraWordmark size="sm" />
        </button>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setChatSearchOpen((v) => !v)}
            title={t.homeSearchInChat}
            aria-label={t.homeSearchInChat}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors cursor-pointer ${
              chatSearchOpen
                ? 'bg-[#1c1917] text-white'
                : 'text-[#78716c] hover:bg-[#efeae4] hover:text-[#1c1917]'
            }`}
          >
            <Search className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleExportCurrentChatMd}
            title={t.homeExportMd}
            aria-label={t.homeExportMd}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#78716c] transition-colors hover:bg-[#efeae4] hover:text-[#1c1917] cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void onClearMessages()}
            title={t.homeNewChat}
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs text-[#78716c] transition-colors hover:bg-[#efeae4] hover:text-[#1c1917] cursor-pointer"
          >
            <SquarePen className="h-3 w-3" />
            {t.homeNewChat}
          </button>
        </div>
      </div>

      {chatSearchOpen && (
        <div className="animate-ea-fade-in flex shrink-0 items-center justify-between gap-2 border-b border-[#e7e0d9] bg-[#fcfaf7] px-4 py-1.5 sm:px-5">
          <div className="mx-auto flex w-full max-w-[720px] items-center gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-[#e7e0d9] bg-white px-3 py-1">
              <Search className="h-3.5 w-3.5 shrink-0 text-[#9b938b]" />
              <input
                type="text"
                autoFocus
                value={chatSearchQuery}
                onChange={(e) => setChatSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setChatSearchOpen(false);
                    setChatSearchQuery('');
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    jumpToChatMatch(chatSearchIndex + (e.shiftKey ? -1 : 1));
                  }
                }}
                placeholder={t.homeSearchPlaceholder}
                className="min-w-0 flex-1 bg-transparent text-xs text-[#1c1917] placeholder:text-[#9b938b] focus:outline-none"
              />
              {chatSearchQuery.trim() && (
                <span className="shrink-0 font-mono text-[10.5px] text-[#78716c]">
                  {chatSearchHitCount > 0
                    ? `${chatSearchIndex + 1}/${chatSearchHitCount}`
                    : t.readerSearchNoMatch}
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={chatSearchHitCount === 0}
              onClick={() => jumpToChatMatch(chatSearchIndex - 1)}
              className="rounded-full border border-[#e7e0d9] bg-white p-1 text-[#44403c] disabled:opacity-35 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={chatSearchHitCount === 0}
              onClick={() => jumpToChatMatch(chatSearchIndex + 1)}
              className="rounded-full border border-[#e7e0d9] bg-white p-1 text-[#44403c] disabled:opacity-35 cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setChatSearchOpen(false);
                setChatSearchQuery('');
              }}
              className="rounded-full p-1 text-[#78716c] hover:bg-[#efeae4] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="min-h-0 min-w-0 w-full flex-1 overflow-x-hidden overflow-y-auto px-4 py-5 sm:px-5">
        <div ref={messagesContainerRef} className="mx-auto w-full min-w-0 max-w-[720px] space-y-6">
          {messages.map((msg, msgIdx) => {
            if (msg.role === 'user') {
              const isEditing = editingMsgId === msg.id;
              const visibleAttachments =
                msg.images && msg.images.length > 0
                  ? (msg.attachments ?? []).filter((att) => att.fileType !== 'image')
                  : (msg.attachments ?? []);
              return (
                <div
                  key={msg.id}
                  className="group animate-ea-fade-up flex min-w-0 flex-col items-end gap-1.5"
                >
                  {msg.images && msg.images.length > 0 && (
                    <div className="flex max-w-[85%] flex-wrap justify-end gap-2">
                      {msg.images.map((img, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() =>
                            setImagePreview({ images: msg.images!, initialIndex: i })
                          }
                          title={t.imagePreviewTitle}
                          aria-label={img.fileName || t.imagePreviewTitle}
                          className="overflow-hidden rounded-xl border border-[#e7e0d9] bg-white copilot-card-shadow transition-transform hover:scale-[1.02] cursor-zoom-in"
                        >
                          <img
                            src={img.dataUrl}
                            alt={img.fileName}
                            className="h-24 w-auto max-w-[200px] object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                  {visibleAttachments.length > 0 && (
                    <div className="flex flex-wrap justify-end gap-1.5">
                      {visibleAttachments.map((att, i) => (
                        <span
                          key={i}
                          className="inline-flex items-center gap-1 rounded-full border border-[#e7e0d9] bg-white px-2.5 py-0.5 text-[11px] text-[#57534e]"
                        >
                          <FileText className="h-3 w-3 text-[#9b938b]" />
                          {att.fileName}
                        </span>
                      ))}
                    </div>
                  )}
                  {isEditing ? (
                    <div className="w-full max-w-[560px] rounded-2xl border border-[#e7e0d9] bg-white p-3 copilot-card-shadow space-y-2.5">
                      <textarea
                        autoFocus
                        rows={3}
                        value={editingDraft}
                        onChange={(e) => setEditingDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.preventDefault();
                            setEditingMsgId(null);
                            setEditingDraft('');
                          } else if (
                            e.key === 'Enter' &&
                            (!e.shiftKey || e.ctrlKey || e.metaKey)
                          ) {
                            e.preventDefault();
                            const trimmed = editingDraft.trim();
                            if (trimmed && !isRouting) {
                              setEditingMsgId(null);
                              setEditingDraft('');
                              void onEditResend(msg.id, trimmed, {
                                webSearch: webSearchEnabled,
                                contextRefs: contextRefs.length > 0 ? contextRefs : undefined,
                                answerStyle: answerStyle !== 'default' ? answerStyle : undefined,
                              });
                            }
                          }
                        }}
                        className="w-full resize-none bg-transparent text-[14px] leading-relaxed text-[#1c1917] focus:outline-none"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMsgId(null);
                            setEditingDraft('');
                          }}
                          className="rounded-full px-3 py-1 text-xs font-medium text-[#6e6760] transition-colors hover:bg-[#efeae4] hover:text-[#1c1917] cursor-pointer"
                        >
                          {t.chatEditCancel}
                        </button>
                        <button
                          type="button"
                          disabled={!editingDraft.trim() || isRouting}
                          onClick={() => {
                            const trimmed = editingDraft.trim();
                            if (!trimmed || isRouting) return;
                            setEditingMsgId(null);
                            setEditingDraft('');
                            void onEditResend(msg.id, trimmed, {
                              webSearch: webSearchEnabled,
                              contextRefs: contextRefs.length > 0 ? contextRefs : undefined,
                              answerStyle: answerStyle !== 'default' ? answerStyle : undefined,
                            });
                          }}
                          className="rounded-full bg-[#1c1917] px-3.5 py-1 text-xs font-medium text-white transition-colors hover:bg-[#332e2b] disabled:opacity-45 cursor-pointer"
                        >
                          {t.chatEditSave}
                        </button>
                      </div>
                    </div>
                  ) : (
                    msg.content && (
                      <>
                        <div className="min-w-0 max-w-[85%] overflow-hidden rounded-2xl bg-[#efeae4] px-4 py-3 text-[14.5px] leading-relaxed text-[#1c1917]">
                          <RichStudyText
                            content={msg.content}
                            compact
                            highlightQuery={activeSearchQuery}
                          />
                        </div>
                        {!isRouting && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsgId(msg.id);
                              setEditingDraft(msg.content);
                            }}
                            title={t.chatEdit}
                            aria-label={t.chatEdit}
                            className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] text-[#9b938b] opacity-60 transition-all hover:bg-[#efeae4] hover:text-[#1c1917] sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 cursor-pointer"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                        )}
                      </>
                    )
                  )}
                </div>
              );
            }

            const prevUserMsg = [...messages.slice(0, msgIdx)]
              .reverse()
              .find((m) => m.role === 'user');
            const prevUserContent = prevUserMsg?.content ?? '';
            const isLatestAssistant =
              msgIdx === messages.length - 1 && Boolean(prevUserMsg);
            const isCopied = copiedMsgId === msg.id;
            const isNoteSaved =
              saveFeedback?.msgId === msg.id && saveFeedback.kind === 'note';
            const isReviewSaved =
              saveFeedback?.msgId === msg.id && saveFeedback.kind === 'review';
            const activeSaveKind =
              saveMenu?.msgId === msg.id ? saveMenu.kind : null;

            return (
              <div key={msg.id} className="animate-ea-fade-up min-w-0 w-full space-y-2.5">
                <div className="min-w-0 w-full text-[15px] leading-[1.75] text-[#292524]">
                  <RichStudyText
                    content={msg.content}
                    compact
                    highlightQuery={activeSearchQuery}
                  />
                </div>

                {((msg.actions && msg.actions.length > 0) ||
                  (msg.citations && msg.citations.length > 0) ||
                  (msg.webSources && msg.webSources.length > 0)) && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {msg.actions?.map((act, idx) => {
                      const Icon = ACTION_ICON[act.target];
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => onTriggerAction(act, msg)}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#1c1917] px-3 py-1.5 text-xs font-medium text-white transition-all hover:bg-[#332e2b] active:scale-[0.97] cursor-pointer"
                        >
                          <Icon className="h-3.5 w-3.5 text-amber-300" />
                          <span>{act.label}</span>
                          <ArrowUpRight className="h-3 w-3 opacity-75" />
                        </button>
                      );
                    })}

                    {msg.citations?.map((cit, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => onOpenCitation(cit)}
                        className="inline-flex items-center gap-1 rounded-full border border-[#e7e0d9] bg-white px-2.5 py-1 text-[11px] font-medium text-[#57534e] transition-colors hover:border-[#1c1917] hover:text-[#1c1917] cursor-pointer"
                      >
                        <FileText className="h-3 w-3 text-[#9b938b]" />
                        <span className="max-w-[180px] truncate">{cit.title}</span>
                        <ArrowUpRight className="h-3 w-3 text-[#9b938b]" />
                      </button>
                    ))}

                    {msg.webSources?.map((src, idx) => (
                      <a
                        key={`w_${idx}`}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full border border-teal-200/80 bg-teal-50/50 px-2.5 py-1 text-[11px] font-medium text-teal-900 transition-colors hover:border-teal-600 hover:bg-teal-50"
                      >
                        <Globe className="h-3 w-3 shrink-0 text-teal-700" />
                        <span className="max-w-[180px] truncate">{src.title}</span>
                        <ArrowUpRight className="h-3 w-3 shrink-0 text-teal-700/80" />
                      </a>
                    ))}
                  </div>
                )}

                <div className="relative flex flex-wrap items-center gap-1 pt-0.5 text-[#9b938b]">
                  <button
                    type="button"
                    onClick={() => void handleCopyMessage(msg.id, msg.content)}
                    title={isCopied ? t.chatCopied : t.chatCopy}
                    aria-label={isCopied ? t.chatCopied : t.chatCopy}
                    className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] transition-colors hover:bg-[#efeae4] hover:text-[#1c1917] cursor-pointer"
                  >
                    {isCopied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-700" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>

                  {isLatestAssistant && !isRouting && (
                    <button
                      type="button"
                      onClick={() =>
                        void onRegenerate({
                          webSearch: webSearchEnabled,
                          contextRefs: contextRefs.length > 0 ? contextRefs : undefined,
                          answerStyle: answerStyle !== 'default' ? answerStyle : undefined,
                        })
                      }
                      title={t.chatRegenerate}
                      aria-label={t.chatRegenerate}
                      className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] transition-colors hover:bg-[#efeae4] hover:text-[#1c1917] cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {courses.length > 0 && (
                    <div
                      ref={activeSaveKind ? saveMenuRef : undefined}
                      className="relative flex items-center gap-1"
                    >
                      <button
                        type="button"
                        onClick={() => handleSaveButtonClick(msg, prevUserContent, 'note')}
                        title={t.chatSaveNote}
                        aria-label={t.chatSaveNote}
                        className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] transition-colors hover:bg-[#efeae4] hover:text-[#1c1917] cursor-pointer"
                      >
                        {isNoteSaved ? (
                          <Check className="h-3.5 w-3.5 text-emerald-700" />
                        ) : (
                          <BookmarkPlus className="h-3.5 w-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSaveButtonClick(msg, prevUserContent, 'review')}
                        title={t.chatSaveReview}
                        aria-label={t.chatSaveReview}
                        className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] transition-colors hover:bg-[#efeae4] hover:text-[#1c1917] cursor-pointer"
                      >
                        {isReviewSaved ? (
                          <Check className="h-3.5 w-3.5 text-emerald-700" />
                        ) : (
                          <CalendarPlus className="h-3.5 w-3.5" />
                        )}
                      </button>

                      {activeSaveKind && (
                        <div className="animate-ea-fade-up absolute bottom-full left-0 z-30 mb-1.5 min-w-[176px] overflow-hidden rounded-xl border border-[#e7e0d9] bg-white py-1 shadow-lg">
                          <div className="px-3 py-1 text-[10px] font-medium text-[#9b938b]">
                            {activeSaveKind === 'note' ? t.chatSaveNote : t.chatSaveReview} · {t.chatPickCourse}
                          </div>
                          {courses.map((course) => (
                            <button
                              key={course.id}
                              type="button"
                              onClick={() =>
                                void executeSaveMessage(
                                  course,
                                  msg,
                                  prevUserContent,
                                  activeSaveKind
                                )
                              }
                              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[#44403c] transition-colors hover:bg-[#f5f0eb] hover:text-[#1c1917] cursor-pointer"
                            >
                              <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: course.accentColor }}
                              />
                              <span className="truncate">{course.name}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {saveFeedback?.msgId === msg.id && (
                    <span className="ml-1 text-[11px] text-emerald-700 animate-ea-fade-in">
                      {saveFeedback.label}
                    </span>
                  )}
                </div>
              </div>
            );
          })}

          {isRouting &&
            (streamingReply ? (
              <div className="min-w-0 w-full space-y-1.5">
                <div className="min-w-0 w-full text-[15px] leading-[1.75] text-[#292524]">
                  <RichStudyText content={streamingReply} compact />
                </div>
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#1c1917]/60 animate-pulse" />
              </div>
            ) : (
              <div className="animate-ea-fade-up flex items-center gap-2 pl-0.5">
                {routingStage === 'searching' && (
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50/80 px-2.5 py-1 text-[11px] font-medium text-teal-800">
                    <Globe className="h-3 w-3 animate-pulse text-teal-600" />
                    <span>{t.homeSearchingWeb}</span>
                  </div>
                )}
                <div className="flex items-center gap-1 rounded-full border border-[#e7e0d9] bg-white px-2.5 py-1.5">
                  <span className="ea-dot-1 h-1.5 w-1.5 rounded-full bg-[#1c1917]" />
                  <span className="ea-dot-2 h-1.5 w-1.5 rounded-full bg-[#1c1917]" />
                  <span className="ea-dot-3 h-1.5 w-1.5 rounded-full bg-[#1c1917]" />
                </div>
              </div>
            ))}

          <div ref={bottomRef} />
        </div>
      </div>

      <div
        ref={activeComposerWrapRef}
        className="shrink-0 bg-gradient-to-t from-[#faf6f2] via-[#faf6f2] to-transparent px-5 pt-2 pb-[68px] md:pb-4 will-change-transform"
      >
        <div className="mx-auto flex max-w-[720px] flex-col items-center">
          {renderComposer(false)}
          {renderDueWhisper(1)}
        </div>
      </div>

      {renderRightReviewDrawer()}
      {renderImagePreviewModal()}
    </div>
  );
}
