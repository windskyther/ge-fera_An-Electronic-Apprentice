import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Bookmark,
  Brain,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Crop,
  Edit3,
  Languages,
  Lightbulb,
  Link2,
  ListTree,
  Loader2,
  Maximize2,
  Moon,
  PenTool,
  Plus,
  ScanText,
  Search,
  Sigma,
  Sparkles,
  Sun,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  findCrossCourseConnections,
  type AssistMode,
  type ConnectionTargetType,
  type Course,
  type HelpLevel,
  type KnowledgeMatch,
  type ReferenceDocument,
  type SketchCheckResult,
  type StudyAnnotation,
  type StudyAssistResult,
  type StudyCapture,
  type StudyConnection,
} from '@core/index.js';
import { useI18n } from '../../i18n/index.js';
import type { StudySession } from '../../store/db.js';
import { RichStudyText } from '../RichText/RichStudyText.js';
const SketchPadModal = lazy(() =>
  import('../Sketch/SketchPadModal.js').then((m) => ({ default: m.SketchPadModal }))
);

interface ReaderWorkspaceProps {
  courses: Course[];
  documents: ReferenceDocument[];
  annotations: StudyAnnotation[];
  captures: StudyCapture[];
  connections: StudyConnection[];
  dismissedConnectionKeys: string[];
  sessions: StudySession[];
  activeDocumentId: string | null;
  targetLocation: string | null;
  isAssisting: boolean;
  isCheckingSketch?: boolean;
  isLaunchingApprentice: boolean;
  getDocumentBlob: (documentId: string) => Promise<Blob | null>;
  onSelectDocument: (documentId: string, location?: string | null) => void;
  onBackToCourse: (courseId: string) => void;
  onAssistSelection: (params: {
    courseId: string;
    documentId: string;
    location: string;
    selectedText: string;
    surroundingContext?: string;
    mode: AssistMode;
    helpLevel: Exclude<HelpLevel, 'L3'>;
    userQuestion?: string;
  }) => Promise<StudyAssistResult>;
  onAddAnnotation: (
    params: Omit<StudyAnnotation, 'id' | 'createdAt' | 'updatedAt'> & { addToReview?: boolean }
  ) => Promise<StudyAnnotation>;
  onUpdateAnnotation: (
    annotationId: string,
    patch: Partial<Pick<StudyAnnotation, 'quote' | 'note' | 'isTerm' | 'kind'>>
  ) => Promise<void>;
  onDeleteAnnotation: (annotationId: string) => Promise<void>;
  onAddConnection: (
    params: Omit<StudyConnection, 'id' | 'createdAt'>
  ) => Promise<StudyConnection>;
  onDeleteConnection: (connectionId: string) => Promise<void>;
  onDismissAutoConnection: (connectionKey: string) => void;
  onInspectCapture: (captureId: string) => void;
  onLaunchApprentice: (params: {
    courseId: string;
    documentId: string;
    focusTitle?: string;
    focusExcerpt?: string;
    location?: string;
  }) => Promise<void>;
  onCheckSketch: (params: {
    courseId: string;
    documentId?: string;
    imageDataUrl: string;
    helpLevel: Exclude<HelpLevel, 'L3'>;
    userNote?: string;
  }) => Promise<SketchCheckResult>;
  onSaveSketchCapture: (params: {
    courseId: string;
    title: string;
    extractedMarkdown: string;
    linkedDocLocation?: string;
    mediaDataUrl: string;
    launchApprentice?: boolean;
  }) => Promise<void>;
  onOpenSession: (sessionId: string) => void;
  onCapturePdfRegion?: (params: {
    courseId: string;
    documentId: string;
    location: string;
    imageDataUrl: string;
    launchApprentice?: boolean;
  }) => Promise<void>;
}

type SideTab = 'assist' | 'connections' | 'notes';

const READER_PAGES_STORAGE_KEY = 'gf_reader_pages';
const READER_PDF_DARK_KEY = 'gf_reader_pdf_dark';

function loadSavedReaderPages(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(READER_PAGES_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : {};
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function saveReaderPage(docId: string, page: number): void {
  if (typeof window === 'undefined' || !docId || page < 1) return;
  try {
    const map = loadSavedReaderPages();
    map[docId] = page;
    window.localStorage.setItem(READER_PAGES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

let readerPdfJsPromise: Promise<typeof import('pdfjs-dist')> | null = null;

async function getPdfJs() {
  if (!readerPdfJsPromise) {
    readerPdfJsPromise = (async () => {
      const pdfjs = await import('pdfjs-dist');
      const resolvedUrl =
        typeof pdfWorkerUrl === 'string' && pdfWorkerUrl.length > 0
          ? new URL(pdfWorkerUrl, window.location.href).href
          : new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href;
      pdfjs.GlobalWorkerOptions.workerSrc = resolvedUrl;
      return pdfjs;
    })();
  }
  return readerPdfJsPromise;
}

export function ReaderWorkspace({
  courses,
  documents,
  annotations,
  captures,
  connections,
  dismissedConnectionKeys,
  sessions,
  activeDocumentId,
  targetLocation,
  isAssisting,
  isCheckingSketch = false,
  isLaunchingApprentice,
  getDocumentBlob,
  onSelectDocument,
  onBackToCourse,
  onAssistSelection,
  onAddAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onAddConnection,
  onDeleteConnection,
  onDismissAutoConnection,
  onInspectCapture,
  onLaunchApprentice,
  onCheckSketch,
  onSaveSketchCapture,
  onOpenSession,
  onCapturePdfRegion,
}: ReaderWorkspaceProps) {
  const { lang, t } = useI18n();
  const courseDocs = useMemo(
    () => documents.filter((d) => d.sessionId === ''),
    [documents]
  );

  const activeDoc =
    documents.find((d) => d.id === activeDocumentId) ?? courseDocs[0] ?? documents[0] ?? null;
  const activeCourse =
    courses.find((c) => c.id === activeDoc?.courseId) ?? courses[0] ?? null;

  const [sideTab, setSideTab] = useState<SideTab>('assist');
  const [helpLevel, setHelpLevel] = useState<HelpLevel>('L1');
  const [selectedText, setSelectedText] = useState('');
  const [userQuestion, setUserQuestion] = useState('');
  const [assistResult, setAssistResult] = useState<StudyAssistResult | null>(null);
  const [assistError, setAssistError] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [sketchOpen, setSketchOpen] = useState(false);

  // Mobile (< lg) swipe-up bottom sheet for Assist / Connections / Notes
  const [isCompactLayout, setIsCompactLayout] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [sheetDragY, setSheetDragY] = useState(0);
  const [isDraggingSheet, setIsDraggingSheet] = useState(false);
  const sheetDragStartYRef = useRef<number | null>(null);
  const sheetWasOpenOnStartRef = useRef(false);

  useEffect(() => {
    const update = () => setIsCompactLayout(window.innerWidth < 1024);
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const handleSheetPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    sheetDragStartYRef.current = e.clientY;
    sheetWasOpenOnStartRef.current = mobileSheetOpen;
    setIsDraggingSheet(true);
    setSheetDragY(0);
  };

  const handleSheetPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (sheetDragStartYRef.current === null) return;
    const dy = e.clientY - sheetDragStartYRef.current;
    if (sheetWasOpenOnStartRef.current) {
      // Dragging down to close
      setSheetDragY(Math.max(0, dy));
    } else {
      // Dragging up from bottom edge to open
      setSheetDragY(Math.min(0, dy));
    }
  };

  const handleSheetPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (sheetDragStartYRef.current === null) return;
    const dy = e.clientY - sheetDragStartYRef.current;
    sheetDragStartYRef.current = null;
    setIsDraggingSheet(false);
    setSheetDragY(0);

    if (sheetWasOpenOnStartRef.current) {
      if (dy > 44) setMobileSheetOpen(false);
    } else {
      if (dy < -28) setMobileSheetOpen(true);
    }
  };

  // Manual annotation create & edit states (in Notes tab)
  const [addingNote, setAddingNote] = useState(false);
  const [newAnnQuote, setNewAnnQuote] = useState('');
  const [newAnnNote, setNewAnnNote] = useState('');
  const [newAnnIsTerm, setNewAnnIsTerm] = useState(false);
  const [editingAnnId, setEditingAnnId] = useState<string | null>(null);
  const [editAnnQuote, setEditAnnQuote] = useState('');
  const [editAnnNote, setEditAnnNote] = useState('');
  const [editAnnIsTerm, setEditAnnIsTerm] = useState(false);

  // Manual link create state (in Connections tab)
  const [addingLink, setAddingLink] = useState(false);
  const [linkTargetKey, setLinkTargetKey] = useState('');
  const [linkNote, setLinkNote] = useState('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfStageRef = useRef<HTMLDivElement | null>(null);
  const [pdfPage, setPdfPage] = useState(1);
  const [pageInputDraft, setPageInputDraft] = useState('1');
  const [pdfTotalPages, setPdfTotalPages] = useState(1);
  const [pdfScale, setPdfScale] = useState(1.2);
  const [livePinchRatio, setLivePinchRatio] = useState(1);
  const [pdfOutline, setPdfOutline] = useState<
    Array<{ id: string; title: string; page: number; level: number }>
  >([]);
  const [pdfOutlineOpen, setPdfOutlineOpen] = useState(false);
  const [cropMode, setCropMode] = useState(false);
  const [cropDraft, setCropDraft] = useState<{
    startX: number;
    startY: number;
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const [croppedRegionUrl, setCroppedRegionUrl] = useState<string | null>(null);
  const [busyCropAction, setBusyCropAction] = useState<'ocr' | 'quiz' | null>(null);
  const cropModeRef = useRef(false);
  cropModeRef.current = cropMode;
  const pdfScaleRef = useRef(pdfScale);
  pdfScaleRef.current = pdfScale;
  const pdfPageRef = useRef(pdfPage);
  pdfPageRef.current = pdfPage;
  const pdfTotalPagesRef = useRef(pdfTotalPages);
  pdfTotalPagesRef.current = pdfTotalPages;
  const [pdfDarkFilter, setPdfDarkFilter] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      const saved = window.localStorage.getItem(READER_PDF_DARK_KEY);
      if (saved === '1') return true;
      if (saved === '0') return false;
    } catch {
      // ignore storage errors
    }
    return document.documentElement.classList.contains('dark');
  });
  const [docSearchOpen, setDocSearchOpen] = useState(false);
  const [docSearchQuery, setDocSearchQuery] = useState('');
  const [docSearchIndex, setDocSearchIndex] = useState(0);
  const [pdfHasBlob, setPdfHasBlob] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfRenderErr, setPdfRenderErr] = useState<string | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pdfDocRef = useRef<any>(null);
  const lastRestoredDocIdRef = useRef<string | null>(null);

  useEffect(() => {
    const onBack = (e: Event) => {
      if (cropMode) {
        e.preventDefault();
        setCropMode(false);
        setCropDraft(null);
      } else if (croppedRegionUrl) {
        e.preventDefault();
        setCroppedRegionUrl(null);
      } else if (sketchOpen) {
        e.preventDefault();
        setSketchOpen(false);
      } else if (pdfOutlineOpen) {
        e.preventDefault();
        setPdfOutlineOpen(false);
      } else if (docSearchOpen) {
        e.preventDefault();
        setDocSearchOpen(false);
      } else if (isCompactLayout && mobileSheetOpen) {
        e.preventDefault();
        setMobileSheetOpen(false);
      }
    };
    window.addEventListener('gf-android-back', onBack);
    return () => window.removeEventListener('gf-android-back', onBack);
  }, [cropMode, croppedRegionUrl, sketchOpen, pdfOutlineOpen, docSearchOpen, isCompactLayout, mobileSheetOpen]);

  useEffect(() => {
    setPageInputDraft(String(pdfPage));
    setCropMode(false);
    setCropDraft(null);
    setCroppedRegionUrl(null);
  }, [pdfPage, activeDoc?.id]);

  useEffect(() => {
    if (activeDoc?.id && activeDoc.fileType === 'pdf' && lastRestoredDocIdRef.current === activeDoc.id) {
      saveReaderPage(activeDoc.id, pdfPage);
    }
  }, [activeDoc?.id, activeDoc?.fileType, pdfPage]);

  useEffect(() => {
    if (!targetLocation) return;
    const m = /(?:第\s*(\d+)\s*页|Page\s*(\d+))/i.exec(targetLocation);
    const num = m?.[1] ?? m?.[2];
    if (num) {
      const p = Number.parseInt(num, 10);
      if (Number.isFinite(p) && p >= 1) {
        setPdfPage(p);
      }
    }
  }, [targetLocation]);

  useEffect(() => {
    let cancelled = false;
    setAssistResult(null);
    setAssistError(null);
    setSelectedText('');
    setPdfRenderErr(null);

    if (!activeDoc || activeDoc.fileType !== 'pdf') {
      pdfDocRef.current = null;
      setPdfHasBlob(false);
      setPdfOutline([]);
      setPdfOutlineOpen(false);
      return;
    }

    const explicitPageMatch = targetLocation
      ? /(?:第\s*(\d+)\s*页|Page\s*(\d+))/i.exec(targetLocation)
      : null;
    const explicitPage = explicitPageMatch
      ? Number.parseInt(explicitPageMatch[1] ?? explicitPageMatch[2], 10)
      : NaN;
    if (lastRestoredDocIdRef.current !== activeDoc.id) {
      lastRestoredDocIdRef.current = activeDoc.id;
      if (Number.isFinite(explicitPage) && explicitPage >= 1) {
        setPdfPage(explicitPage);
      } else {
        const savedMap = loadSavedReaderPages();
        const savedPage = savedMap[activeDoc.id];
        setPdfPage(typeof savedPage === 'number' && savedPage >= 1 ? savedPage : 1);
      }
    }

    setPdfLoading(true);
    void (async () => {
      try {
        const blob = await getDocumentBlob(activeDoc.id);
        if (cancelled) return;
        if (!blob) {
          pdfDocRef.current = null;
          setPdfHasBlob(false);
          setPdfTotalPages(activeDoc.pageCount ?? Math.max(1, activeDoc.pageTexts?.length ?? 1));
          return;
        }
        const pdfjs = await getPdfJs();
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const doc = await pdfjs.getDocument({ data: bytes }).promise;
        if (cancelled) return;
        pdfDocRef.current = doc;
        setPdfHasBlob(true);
        setPdfTotalPages(doc.numPages);
        setPdfPage((prev) => Math.min(Math.max(1, prev), doc.numPages));
        setPdfOutlineOpen(false);

        // Extract native PDF Table of Contents (outline) asynchronously
        try {
          const rawOutline = await doc.getOutline();
          if (!cancelled && Array.isArray(rawOutline) && rawOutline.length > 0) {
            const flat: Array<{ id: string; title: string; page: number; level: number }> = [];
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const resolveDestPage = async (dest: any): Promise<number | null> => {
              if (!dest) return null;
              try {
                const resolved = typeof dest === 'string' ? await doc.getDestination(dest) : dest;
                if (Array.isArray(resolved) && resolved[0]) {
                  const idx = await doc.getPageIndex(resolved[0]);
                  return Number.isFinite(idx) ? idx + 1 : null;
                }
              } catch {
                // ignore unresolvable outline destination
              }
              return null;
            };
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const walk = async (items: any[], level: number) => {
              for (const item of items) {
                if (cancelled || flat.length >= 160) return;
                const title = String(item?.title ?? '').trim();
                const pageNum = await resolveDestPage(item?.dest);
                if (title && pageNum && pageNum >= 1 && pageNum <= doc.numPages) {
                  flat.push({
                    id: `toc_${flat.length}_${pageNum}`,
                    title,
                    page: pageNum,
                    level: Math.min(level, 3),
                  });
                }
                if (Array.isArray(item?.items) && item.items.length > 0) {
                  await walk(item.items, level + 1);
                }
              }
            };
            await walk(rawOutline, 0);
            if (!cancelled) setPdfOutline(flat);
          } else if (!cancelled) {
            setPdfOutline([]);
          }
        } catch {
          if (!cancelled) setPdfOutline([]);
        }

        // Auto fit-to-width once on compact mobile screens
        if (!cancelled && typeof window !== 'undefined' && window.innerWidth < 768) {
          window.setTimeout(() => {
            const stage = pdfStageRef.current;
            if (!cancelled && pdfDocRef.current && stage) {
              void (async () => {
                try {
                  const firstPage = await pdfDocRef.current.getPage(1);
                  const baseVp = firstPage.getViewport({ scale: 1 });
                  const avail = Math.max(220, stage.clientWidth - 28);
                  const nextScale = Math.max(0.55, Math.min(2.2, Number((avail / baseVp.width).toFixed(2))));
                  if (!cancelled && baseVp.width > 0) setPdfScale(nextScale);
                } catch {
                  // ignore
                }
              })();
            }
          }, 80);
        }
      } catch (err) {
        if (!cancelled) {
          setPdfRenderErr(err instanceof Error ? err.message : 'PDF render failed');
          setPdfHasBlob(false);
        }
      } finally {
        if (!cancelled) setPdfLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    activeDoc?.id,
    activeDoc?.fileType,
    activeDoc?.pageCount,
    activeDoc?.pageTexts?.length,
    getDocumentBlob,
  ]);

  useEffect(() => {
    if (!pdfHasBlob || !pdfDocRef.current || !canvasRef.current) return;
    let cancelled = false;

    void (async () => {
      try {
        const page = await pdfDocRef.current.getPage(pdfPage);
        if (cancelled || !canvasRef.current) return;
        const viewport = page.getViewport({ scale: pdfScale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const canvas = canvasRef.current;
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        await page.render({ canvasContext: ctx, viewport }).promise;
      } catch {
        // ignore cancelled transitions
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pdfHasBlob, pdfPage, pdfScale]);

  const fitPdfToWidth = useCallback(async () => {
    if (!pdfDocRef.current || !pdfStageRef.current) return;
    try {
      const page = await pdfDocRef.current.getPage(pdfPageRef.current);
      const baseVp = page.getViewport({ scale: 1 });
      const avail = Math.max(220, pdfStageRef.current.clientWidth - 28);
      if (baseVp.width > 0) {
        setPdfScale(Math.max(0.55, Math.min(2.2, Number((avail / baseVp.width).toFixed(2)))));
      }
    } catch {
      // ignore
    }
  }, []);

  // Mobile touch gestures: 2-finger pinch zoom + edge 1-finger horizontal swipe page turn
  useEffect(() => {
    const el = pdfStageRef.current;
    if (!el || !pdfHasBlob) return;

    let pinchStartDist: number | null = null;
    let pinchStartScale = pdfScaleRef.current;
    let pinchLatestRatio = 1;
    let swipeStart: {
      x: number;
      y: number;
      time: number;
      scrollLeft: number;
      maxScrollLeft: number;
    } | null = null;

    const getTouchDist = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (cropModeRef.current) return;
      if (e.touches.length === 2) {
        swipeStart = null;
        pinchStartDist = Math.max(10, getTouchDist(e.touches[0], e.touches[1]));
        pinchStartScale = pdfScaleRef.current;
        pinchLatestRatio = 1;
      } else if (e.touches.length === 1 && pinchStartDist === null) {
        const touch = e.touches[0];
        swipeStart = {
          x: touch.clientX,
          y: touch.clientY,
          time: Date.now(),
          scrollLeft: el.scrollLeft,
          maxScrollLeft: Math.max(0, el.scrollWidth - el.clientWidth),
        };
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (cropModeRef.current) return;
      if (e.touches.length === 2 && pinchStartDist !== null) {
        e.preventDefault();
        const dist = getTouchDist(e.touches[0], e.touches[1]);
        const rawRatio = dist / pinchStartDist;
        const clampedScale = Math.max(0.55, Math.min(2.4, pinchStartScale * rawRatio));
        pinchLatestRatio = clampedScale / pinchStartScale;
        setLivePinchRatio(pinchLatestRatio);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (pinchStartDist !== null && e.touches.length < 2) {
        const committed = Math.max(
          0.55,
          Math.min(2.4, Number((pinchStartScale * pinchLatestRatio).toFixed(2)))
        );
        pinchStartDist = null;
        pinchLatestRatio = 1;
        setLivePinchRatio(1);
        setPdfScale(committed);
        return;
      }

      if (swipeStart && e.touches.length === 0 && e.changedTouches.length === 1) {
        const touch = e.changedTouches[0];
        const dx = touch.clientX - swipeStart.x;
        const dy = touch.clientY - swipeStart.y;
        const elapsed = Date.now() - swipeStart.time;
        const hasSelection = Boolean(window.getSelection()?.toString().trim());
        const start = swipeStart;
        swipeStart = null;

        if (
          !hasSelection &&
          elapsed < 480 &&
          Math.abs(dx) >= 56 &&
          Math.abs(dx) > Math.abs(dy) * 1.6
        ) {
          if (dx < 0 && start.scrollLeft >= start.maxScrollLeft - 8) {
            setPdfPage((p) => Math.min(pdfTotalPagesRef.current, p + 1));
          } else if (dx > 0 && start.scrollLeft <= 8) {
            setPdfPage((p) => Math.max(1, p - 1));
          }
        }
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [pdfHasBlob]);

  const currentLocation = useMemo(() => {
    if (!activeDoc) return lang === 'en' ? 'Body' : '正文';
    if (activeDoc.fileType === 'pdf') return lang === 'en' ? `Page ${pdfPage}` : `第 ${pdfPage} 页`;
    return targetLocation || activeDoc.outline?.[0]?.location || (lang === 'en' ? 'Body' : '正文');
  }, [activeDoc, pdfPage, targetLocation, lang]);

  const activePageText = useMemo(() => {
    if (!activeDoc) return '';
    if (activeDoc.fileType === 'pdf') {
      const fromPage = activeDoc.pageTexts?.find((p) => p.page === pdfPage)?.text;
      if (fromPage) return fromPage;
      const fromChunks = activeDoc.chunks
        .filter((c) => c.location.startsWith(`第 ${pdfPage} 页`))
        .map((c) => c.text)
        .join('\n\n');
      return fromChunks || activeDoc.chunks[0]?.text || '';
    }
    return (
      activeDoc.sourceMarkdown ||
      activeDoc.chunks.map((c) => `## ${c.location}\n\n${c.text}`).join('\n\n')
    );
  }, [activeDoc, pdfPage]);

  const crossCourseMatches = useMemo(() => {
    if (!activeDoc || !activeCourse) return [];
    const contextSource = selectedText.trim() || activePageText;
    if (!contextSource.trim()) return [];
    return findCrossCourseConnections(
      activeCourse.id,
      activeDoc.id,
      contextSource,
      {
        courses,
        documents: courseDocs.length > 0 ? courseDocs : documents,
        annotations,
        captures,
        sessions,
      },
      6
    );
  }, [
    activeDoc,
    activeCourse,
    selectedText,
    activePageText,
    courses,
    courseDocs,
    documents,
    annotations,
    captures,
    sessions,
  ]);

  const docAnnotations = useMemo(
    () => (activeDoc ? annotations.filter((a) => a.documentId === activeDoc.id) : []),
    [annotations, activeDoc]
  );

  const docManualConnections = useMemo(
    () => (activeDoc ? connections.filter((c) => c.sourceDocumentId === activeDoc.id) : []),
    [connections, activeDoc]
  );

  const visibleAutoMatches = useMemo(() => {
    if (!activeDoc) return [];
    const dismissed = new Set(dismissedConnectionKeys);
    return crossCourseMatches.filter(
      (m) => !dismissed.has(`${activeDoc.id}::${m.sourceType}:${m.sourceId}:${m.location}`)
    );
  }, [activeDoc, crossCourseMatches, dismissedConnectionKeys]);

  const courseNameById = useMemo(
    () => new Map(courses.map((c) => [c.id, c.name])),
    [courses]
  );

  const linkableDocs = useMemo(
    () => (courseDocs.length > 0 ? courseDocs : documents).filter((d) => d.id !== activeDoc?.id),
    [courseDocs, documents, activeDoc?.id]
  );

  const docSearchMatches = useMemo(() => {
    const q = docSearchQuery.trim().toLowerCase();
    if (!activeDoc || !q) return [] as Array<{ page?: number; location: string; snippet: string }>;
    const hits: Array<{ page?: number; location: string; snippet: string }> = [];
    const buildSnippet = (text: string, idx: number) => {
      const clean = text.replace(/\s+/g, ' ');
      const start = Math.max(0, idx - 22);
      const end = Math.min(clean.length, idx + q.length + 54);
      return `${start > 0 ? '…' : ''}${clean.slice(start, end)}${end < clean.length ? '…' : ''}`;
    };

    if (activeDoc.fileType === 'pdf' && activeDoc.pageTexts && activeDoc.pageTexts.length > 0) {
      for (const pt of activeDoc.pageTexts) {
        const lower = pt.text.toLowerCase();
        const idx = lower.indexOf(q);
        if (idx >= 0) {
          hits.push({
            page: pt.page,
            location: lang === 'en' ? `Page ${pt.page}` : `第 ${pt.page} 页`,
            snippet: buildSnippet(pt.text, idx),
          });
        }
      }
      return hits;
    }

    for (const chunk of activeDoc.chunks) {
      const lower = chunk.text.toLowerCase();
      const idx = lower.indexOf(q);
      if (idx >= 0) {
        const pm = /(?:第\s*(\d+)\s*页|Page\s*(\d+))/i.exec(chunk.location);
        const page = pm ? Number.parseInt(pm[1] ?? pm[2], 10) : undefined;
        hits.push({
          page: page && Number.isFinite(page) ? page : undefined,
          location: chunk.location,
          snippet: buildSnippet(chunk.text, idx),
        });
      }
    }
    return hits;
  }, [activeDoc, docSearchQuery, lang]);

  useEffect(() => {
    setDocSearchIndex(0);
    const first = docSearchMatches[0];
    if (first?.page && activeDoc?.fileType === 'pdf') {
      setPdfPage(Math.min(Math.max(1, first.page), pdfTotalPages));
    }
  }, [docSearchQuery, activeDoc?.id]);

  const jumpToSearchMatch = (nextIdx: number) => {
    if (docSearchMatches.length === 0) return;
    const wrapped = (nextIdx + docSearchMatches.length) % docSearchMatches.length;
    setDocSearchIndex(wrapped);
    const match = docSearchMatches[wrapped];
    if (match?.page && activeDoc?.fileType === 'pdf') {
      setPdfPage(Math.min(Math.max(1, match.page), pdfTotalPages));
    }
  };

  const togglePdfDarkFilter = () => {
    setPdfDarkFilter((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(READER_PDF_DARK_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const commitPageJump = () => {
    const parsed = Number.parseInt(pageInputDraft.trim(), 10);
    if (Number.isFinite(parsed)) {
      const clamped = Math.min(Math.max(1, parsed), Math.max(1, pdfTotalPages));
      setPdfPage(clamped);
      setPageInputDraft(String(clamped));
    } else {
      setPageInputDraft(String(pdfPage));
    }
  };

  const captureBrowserSelection = useCallback(() => {
    const sel = window.getSelection()?.toString().trim();
    if (sel && sel.length >= 3) {
      setSelectedText(sel.slice(0, 1200));
    }
  }, []);

  const flashToast = (msg: string) => {
    setSavedToast(msg);
    setTimeout(() => setSavedToast(null), 2000);
  };

  const handleRunAssist = async (mode: AssistMode) => {
    if (!activeDoc || !activeCourse) return;
    const excerpt = selectedText.trim() || activePageText.slice(0, 700);
    if (!excerpt) return;

    if (helpLevel === 'L3') {
      await onLaunchApprentice({
        courseId: activeCourse.id,
        documentId: activeDoc.id,
        focusExcerpt: excerpt,
        location: currentLocation,
      });
      return;
    }

    setAssistError(null);
    setSideTab('assist');
    try {
      const res = await onAssistSelection({
        courseId: activeCourse.id,
        documentId: activeDoc.id,
        location: currentLocation,
        selectedText: excerpt,
        surroundingContext: activePageText.slice(0, 1000),
        mode,
        helpLevel,
        userQuestion: userQuestion.trim() || undefined,
      });
      setAssistResult(res);
    } catch (err) {
      setAssistError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSaveAnnotation = async (options: {
    quote: string;
    translation?: string;
    explanation?: string;
    note?: string;
    isTerm?: boolean;
    addToReview?: boolean;
  }) => {
    if (!activeDoc || !activeCourse || !options.quote.trim()) return;
    await onAddAnnotation({
      courseId: activeCourse.id,
      documentId: activeDoc.id,
      documentName: activeDoc.fileName,
      location: currentLocation,
      quote: options.quote.trim(),
      translation: options.translation,
      explanation: options.explanation,
      note: (options.note ?? noteDraft).trim(),
      kind: options.isTerm ? 'term' : 'note',
      isTerm: Boolean(options.isTerm),
      helpLevel,
      addToReview: options.addToReview,
    });
    setNoteDraft('');
    flashToast(options.isTerm ? t.readerSavedTermToast : t.readerSavedNoteToast);
  };

  const handleConnectionClick = (match: KnowledgeMatch) => {
    if (match.documentId) {
      onSelectDocument(match.documentId, match.location);
    } else if (match.sessionId) {
      onOpenSession(match.sessionId);
    } else {
      onBackToCourse(match.courseId);
    }
  };

  if (!activeDoc || !activeCourse) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 text-center">
        <BookOpen className="h-8 w-8 text-[#a8a29e]" />
        <div className="mt-2.5 text-sm font-semibold text-[#1c1917]">{t.readerEmpty}</div>
        {courses[0] && (
          <button
            type="button"
            onClick={() => onBackToCourse(courses[0].id)}
            className="mt-3 rounded-full bg-[#1c1917] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#332e2b] cursor-pointer"
          >
            {t.readerGoCourse}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex min-h-0 min-w-0 w-full flex-1 flex-col overflow-hidden">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#e7e0d9] bg-white/90 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => onBackToCourse(activeCourse.id)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#57534e] hover:bg-[#f3eeea] hover:text-[#1c1917] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{activeCourse.name.split('·')[0].trim()}</span>
          </button>
          <span className="text-[#d6cec6]">/</span>
          <select
            value={activeDoc.id}
            onChange={(e) => onSelectDocument(e.target.value)}
            className="max-w-[220px] truncate rounded-lg border border-[#e7e0d9] bg-[#faf6f2] px-2.5 py-1 text-xs font-semibold text-[#1c1917] focus:border-[#1c1917] focus:outline-none sm:max-w-[320px]"
          >
            {(courseDocs.length > 0 ? courseDocs : documents).map((d) => (
              <option key={d.id} value={d.id}>
                {d.fileName}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          {activeDoc.fileType === 'pdf' && (
            <div className="flex items-center gap-1 rounded-full border border-[#e7e0d9] bg-[#faf6f2] px-2 py-1 text-xs">
              <button
                type="button"
                disabled={pdfPage <= 1}
                onClick={() => setPdfPage((p) => Math.max(1, p - 1))}
                className="rounded p-0.5 text-[#44403c] hover:bg-white disabled:opacity-35 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="inline-flex items-center px-1 font-mono text-[11px] font-medium text-[#1c1917]">
                <input
                  type="text"
                  inputMode="numeric"
                  value={pageInputDraft}
                  onChange={(e) => setPageInputDraft(e.target.value.replace(/[^\d]/g, ''))}
                  onBlur={commitPageJump}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitPageJump();
                      e.currentTarget.blur();
                    }
                  }}
                  title={t.readerJumpPageTitle}
                  aria-label={t.readerJumpPageTitle}
                  className="w-7 rounded bg-transparent text-center font-mono text-[11px] font-medium text-[#1c1917] focus:bg-white focus:outline-none"
                />
                <span className="text-[#9b938b]">/{pdfTotalPages}</span>
              </span>
              <button
                type="button"
                disabled={pdfPage >= pdfTotalPages}
                onClick={() => setPdfPage((p) => Math.min(pdfTotalPages, p + 1))}
                className="rounded p-0.5 text-[#44403c] hover:bg-white disabled:opacity-35 cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
              {pdfHasBlob && (
                <>
                  <span className="mx-1 h-3 w-px bg-[#ded7cf]" />
                  <button
                    type="button"
                    onClick={() => setPdfScale((s) => Math.max(0.7, Number((s - 0.15).toFixed(2))))}
                    className="rounded p-0.5 text-[#44403c] hover:bg-white cursor-pointer"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPdfScale((s) => Math.min(2.2, Number((s + 0.15).toFixed(2))))}
                    className="rounded p-0.5 text-[#44403c] hover:bg-white cursor-pointer"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void fitPdfToWidth()}
                    title={t.readerFitWidth}
                    aria-label={t.readerFitWidth}
                    className="rounded p-0.5 text-[#44403c] hover:bg-white cursor-pointer"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </button>
                  {pdfOutline.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setPdfOutlineOpen((v) => !v)}
                      title={t.readerTocTitle}
                      aria-label={t.readerTocTitle}
                      aria-pressed={pdfOutlineOpen}
                      className={`rounded p-0.5 transition-colors cursor-pointer ${
                        pdfOutlineOpen
                          ? 'bg-[#1c1917] text-white'
                          : 'text-[#44403c] hover:bg-white'
                      }`}
                    >
                      <ListTree className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {onCapturePdfRegion && (
                    <button
                      type="button"
                      onClick={() => {
                        setCroppedRegionUrl(null);
                        setCropDraft(null);
                        setCropMode((v) => !v);
                      }}
                      title={t.readerCropRegionTitle}
                      aria-label={t.readerCropRegionTitle}
                      aria-pressed={cropMode}
                      className={`rounded p-0.5 transition-colors cursor-pointer ${
                        cropMode
                          ? 'bg-[#1c1917] text-white'
                          : 'text-[#44403c] hover:bg-white'
                      }`}
                    >
                      <Crop className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={togglePdfDarkFilter}
                    title={t.readerPdfDarkToggle}
                    aria-pressed={pdfDarkFilter}
                    className={`rounded p-0.5 transition-colors cursor-pointer ${
                      pdfDarkFilter
                        ? 'bg-[#1c1917] text-white'
                        : 'text-[#44403c] hover:bg-white'
                    }`}
                  >
                    {pdfDarkFilter ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                  </button>
                </>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setDocSearchOpen((v) => !v)}
            title={t.readerSearchTitle}
            aria-label={t.readerSearchTitle}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors cursor-pointer ${
              docSearchOpen
                ? 'border-[#1c1917] bg-[#1c1917] text-white'
                : 'border-[#e7e0d9] bg-[#faf6f2] text-[#1c1917] hover:border-[#1c1917]'
            }`}
          >
            <Search className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setSketchOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e0d9] bg-[#faf6f2] px-3 py-1.5 text-xs font-medium text-[#1c1917] hover:border-[#1c1917] transition-colors cursor-pointer"
          >
            <PenTool className="h-3.5 w-3.5" />
            {t.sketchOpenBtn}
          </button>

          <button
            type="button"
            disabled={isLaunchingApprentice}
            onClick={() =>
              void onLaunchApprentice({
                courseId: activeCourse.id,
                documentId: activeDoc.id,
                focusExcerpt: selectedText.trim() || activePageText.slice(0, 700),
                location: currentLocation,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-full bg-[#1c1917] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#332e2b] disabled:opacity-50 cursor-pointer"
          >
            {isLaunchingApprentice ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Brain className="h-3.5 w-3.5 text-amber-300" />
            )}
            {t.courseTestApprenticeBtn}
          </button>
        </div>
      </header>

      {docSearchOpen && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#e7e0d9] bg-[#fcfaf7] px-4 py-2 animate-ea-fade-in">
          <div className="flex min-w-[200px] flex-1 items-center gap-2 rounded-full border border-[#e7e0d9] bg-white px-3 py-1">
            <Search className="h-3.5 w-3.5 shrink-0 text-[#9b938b]" />
            <input
              type="text"
              autoFocus
              value={docSearchQuery}
              onChange={(e) => setDocSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setDocSearchOpen(false);
                  setDocSearchQuery('');
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  jumpToSearchMatch(docSearchIndex + (e.shiftKey ? -1 : 1));
                }
              }}
              placeholder={t.readerSearchPlaceholder}
              className="min-w-0 flex-1 bg-transparent text-xs text-[#1c1917] placeholder:text-[#9b938b] focus:outline-none"
            />
            {docSearchQuery.trim() && (
              <span className="shrink-0 font-mono text-[10.5px] text-[#78716c]">
                {docSearchMatches.length > 0
                  ? `${docSearchIndex + 1}/${docSearchMatches.length}`
                  : t.readerSearchNoMatch}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={docSearchMatches.length === 0}
              onClick={() => jumpToSearchMatch(docSearchIndex - 1)}
              className="rounded-full border border-[#e7e0d9] bg-white p-1 text-[#44403c] hover:border-[#1c1917] disabled:opacity-35 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={docSearchMatches.length === 0}
              onClick={() => jumpToSearchMatch(docSearchIndex + 1)}
              className="rounded-full border border-[#e7e0d9] bg-white p-1 text-[#44403c] hover:border-[#1c1917] disabled:opacity-35 cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setDocSearchOpen(false);
                setDocSearchQuery('');
              }}
              className="rounded-full p-1 text-[#78716c] hover:bg-[#efeae4] hover:text-[#1c1917] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {docSearchMatches[docSearchIndex] && (
            <div className="w-full truncate text-[11px] text-[#6e6760]">
              <span className="font-mono text-[#9b938b]">
                [{docSearchMatches[docSearchIndex].location}]
              </span>{' '}
              {docSearchMatches[docSearchIndex].snippet}
            </div>
          )}
        </div>
      )}

      <div className="relative flex min-h-0 min-w-0 w-full flex-1 flex-col overflow-hidden lg:flex-row">
        <div
          onMouseUp={captureBrowserSelection}
          onTouchEnd={captureBrowserSelection}
          className="min-h-0 min-w-0 w-full flex-1 overflow-x-hidden overflow-y-auto px-4 pt-5 pb-28 sm:px-8 lg:pb-5"
        >
          <div className="mx-auto w-full min-w-0 max-w-[760px] space-y-4">
            {activeDoc.fileType === 'pdf' ? (
              <div className="space-y-4">
                {pdfLoading && (
                  <div className="flex items-center justify-center gap-2 rounded-2xl border border-[#e7e0d9] bg-white py-14 text-xs text-[#78716c]">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t.readerLoadingPdf}
                  </div>
                )}
                {pdfRenderErr && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
                    {pdfRenderErr}
                  </div>
                )}
                {pdfHasBlob && !pdfLoading && (
                  <div className="space-y-2.5">
                    {pdfOutlineOpen && pdfOutline.length > 0 && (
                      <div className="animate-ea-fade-in max-h-[280px] overflow-y-auto rounded-2xl border border-[#e7e0d9] bg-white p-2 copilot-card-shadow">
                        <div className="mb-1 flex items-center justify-between px-2 py-1 text-[11px] font-semibold text-[#6e6760]">
                          <span>{t.readerTocTitle}</span>
                          <button
                            type="button"
                            onClick={() => setPdfOutlineOpen(false)}
                            className="rounded p-0.5 hover:bg-[#f3eeea] hover:text-[#1c1917] cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="space-y-0.5">
                          {pdfOutline.map((item) => {
                            const isCurrent = item.page === pdfPage;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                  setPdfPage(item.page);
                                  setPdfOutlineOpen(false);
                                }}
                                style={{ paddingLeft: `${10 + item.level * 14}px` }}
                                className={`flex w-full items-center justify-between gap-2 rounded-lg pr-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                                  isCurrent
                                    ? 'bg-[#f3eeea] font-semibold text-[#1c1917]'
                                    : 'text-[#44403c] hover:bg-[#faf6f2] hover:text-[#1c1917]'
                                }`}
                              >
                                <span className="min-w-0 flex-1 truncate">{item.title}</span>
                                <span className="shrink-0 font-mono text-[10px] text-[#9b938b]">
                                  p.{item.page}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    {cropMode && (
                      <div className="animate-ea-fade-in flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-1.5 text-xs text-amber-900">
                        <span className="inline-flex items-center gap-1.5">
                          <Crop className="h-3.5 w-3.5" />
                          {t.readerCropHint}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setCropMode(false);
                            setCropDraft(null);
                          }}
                          className="rounded p-0.5 hover:bg-amber-100 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                    {croppedRegionUrl && onCapturePdfRegion && (
                      <div className="animate-ea-fade-in flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#e7e0d9] bg-white p-2.5 copilot-card-shadow">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <img
                            src={croppedRegionUrl}
                            alt="Cropped PDF region"
                            className="h-12 max-w-[140px] rounded-lg border border-[#e7e0d9] bg-white object-contain"
                          />
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={Boolean(busyCropAction)}
                              onClick={async () => {
                                setBusyCropAction('ocr');
                                try {
                                  await onCapturePdfRegion({
                                    courseId: activeCourse.id,
                                    documentId: activeDoc.id,
                                    location: currentLocation,
                                    imageDataUrl: croppedRegionUrl,
                                    launchApprentice: false,
                                  });
                                  setCroppedRegionUrl(null);
                                } finally {
                                  setBusyCropAction(null);
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-full bg-[#1c1917] px-3 py-1.5 text-[11px] font-medium text-white hover:bg-[#332e2b] disabled:opacity-50 cursor-pointer"
                            >
                              {busyCropAction === 'ocr' ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <ScanText className="h-3 w-3 text-amber-300" />
                              )}
                              {t.readerCropOcrBtn}
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(busyCropAction)}
                              onClick={async () => {
                                setBusyCropAction('quiz');
                                try {
                                  await onCapturePdfRegion({
                                    courseId: activeCourse.id,
                                    documentId: activeDoc.id,
                                    location: currentLocation,
                                    imageDataUrl: croppedRegionUrl,
                                    launchApprentice: true,
                                  });
                                  setCroppedRegionUrl(null);
                                } finally {
                                  setBusyCropAction(null);
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-full border border-[#e7e0d9] bg-[#faf6f2] px-3 py-1.5 text-[11px] font-medium text-[#1c1917] hover:border-[#1c1917] disabled:opacity-50 cursor-pointer"
                            >
                              {busyCropAction === 'quiz' ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Brain className="h-3 w-3 text-amber-600" />
                              )}
                              {t.readerCropQuizBtn}
                            </button>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCroppedRegionUrl(null)}
                          className="rounded-full p-1 text-[#78716c] hover:bg-[#f3eeea] hover:text-[#1c1917] cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                    <div
                      ref={pdfStageRef}
                      className="flex justify-center overflow-x-auto rounded-2xl border border-[#e7e0d9] bg-[#ebe5de] p-3 sm:p-5"
                    >
                      <div className="relative inline-block">
                        <canvas
                          ref={canvasRef}
                          style={{
                            ...(pdfDarkFilter
                              ? {
                                  filter:
                                    'invert(0.88) hue-rotate(180deg) brightness(0.95) contrast(0.92)',
                                }
                              : {}),
                            ...(livePinchRatio !== 1
                              ? {
                                  transform: `scale(${livePinchRatio})`,
                                  transformOrigin: 'top center',
                                }
                              : {}),
                          }}
                          className="block rounded-lg bg-white shadow-md transition-[filter] duration-200"
                        />
                        {cropMode && (
                          <div
                            onPointerDown={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              e.currentTarget.setPointerCapture(e.pointerId);
                              const rect = e.currentTarget.getBoundingClientRect();
                              const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
                              const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
                              setCropDraft({ startX: x, startY: y, x, y, w: 0, h: 0 });
                            }}
                            onPointerMove={(e) => {
                              if (!cropDraft) return;
                              e.preventDefault();
                              e.stopPropagation();
                              const rect = e.currentTarget.getBoundingClientRect();
                              const cx = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
                              const cy = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
                              setCropDraft({
                                startX: cropDraft.startX,
                                startY: cropDraft.startY,
                                x: Math.min(cropDraft.startX, cx),
                                y: Math.min(cropDraft.startY, cy),
                                w: Math.abs(cx - cropDraft.startX),
                                h: Math.abs(cy - cropDraft.startY),
                              });
                            }}
                            onPointerUp={(e) => {
                              if (!cropDraft || !canvasRef.current) {
                                setCropDraft(null);
                                return;
                              }
                              e.preventDefault();
                              e.stopPropagation();
                              const finalBox = cropDraft;
                              setCropDraft(null);
                              if (finalBox.w < 16 || finalBox.h < 16) return;

                              const canvas = canvasRef.current;
                              const rect = e.currentTarget.getBoundingClientRect();
                              const scaleX = rect.width > 0 ? canvas.width / rect.width : 1;
                              const scaleY = rect.height > 0 ? canvas.height / rect.height : 1;
                              const sx = Math.max(0, Math.floor(finalBox.x * scaleX));
                              const sy = Math.max(0, Math.floor(finalBox.y * scaleY));
                              const sw = Math.min(canvas.width - sx, Math.ceil(finalBox.w * scaleX));
                              const sh = Math.min(canvas.height - sy, Math.ceil(finalBox.h * scaleY));
                              if (sw < 16 || sh < 16) return;

                              const out = document.createElement('canvas');
                              out.width = sw;
                              out.height = sh;
                              const ctx = out.getContext('2d');
                              if (!ctx) return;
                              ctx.fillStyle = '#ffffff';
                              ctx.fillRect(0, 0, sw, sh);
                              ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
                              let dataUrl = out.toDataURL('image/png');
                              if (dataUrl.length > 1_500_000) {
                                dataUrl = out.toDataURL('image/jpeg', 0.9);
                              }
                              setCroppedRegionUrl(dataUrl);
                              setCropMode(false);
                            }}
                            onPointerCancel={() => setCropDraft(null)}
                            className="touch-none absolute inset-0 z-10 cursor-crosshair rounded-lg bg-[#1c1917]/15"
                          >
                            {cropDraft && cropDraft.w > 2 && cropDraft.h > 2 && (
                              <div
                                style={{
                                  left: `${cropDraft.x}px`,
                                  top: `${cropDraft.y}px`,
                                  width: `${cropDraft.w}px`,
                                  height: `${cropDraft.h}px`,
                                }}
                                className="pointer-events-none absolute border-2 border-amber-500 bg-amber-300/15 shadow-[0_0_0_9999px_rgba(28,25,23,0.28)]"
                              />
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                <div className="min-w-0 w-full overflow-hidden rounded-2xl border border-[#e7e0d9] bg-white p-5 copilot-card-shadow">
                  <div className="mb-2.5 flex items-center justify-between border-b border-[#f0eae4] pb-2">
                    <span className="text-xs font-semibold text-[#1c1917]">{currentLocation}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedText(activePageText.slice(0, 900));
                        if (isCompactLayout) setMobileSheetOpen(true);
                      }}
                      className="rounded-lg bg-[#f3eeea] px-2.5 py-1 text-[11px] font-medium text-[#1c1917] hover:bg-[#1c1917] hover:text-white cursor-pointer"
                    >
                      {t.readerSelectPage}
                    </button>
                  </div>
                  <RichStudyText
                    content={activePageText || t.readerNoPageText}
                    className="text-[14px] text-[#292524]"
                  />
                </div>
              </div>
            ) : (
              <article className="min-w-0 w-full overflow-hidden rounded-3xl border border-[#e7e0d9] bg-white px-5 py-6 copilot-card-shadow sm:px-9 sm:py-9">
                <RichStudyText content={activePageText} className="text-[14.5px] text-[#292524]" />
              </article>
            )}
          </div>
        </div>

        {/* Mobile (< lg) Bottom Edge Swipe-Up Grab Strip sitting cleanly above the fixed 3-slot dock */}
        {isCompactLayout && !mobileSheetOpen && (
          <div
            onPointerDown={handleSheetPointerDown}
            onPointerMove={handleSheetPointerMove}
            onPointerUp={handleSheetPointerUp}
            onPointerCancel={handleSheetPointerUp}
            aria-label="Swipe up for Assist, Links and Notes"
            className="touch-none absolute inset-x-0 bottom-[62px] z-20 flex h-11 items-end justify-center bg-gradient-to-t from-[#faf6f2]/95 via-[#faf6f2]/45 to-transparent pb-2 md:bottom-0 cursor-grab active:cursor-grabbing"
          >
            <span className="h-1.5 w-12 rounded-full bg-[#cfc6bd]" />
          </div>
        )}

        {/* Mobile (< lg) Tap-to-Close Scrim when sheet is expanded */}
        {isCompactLayout && mobileSheetOpen && (
          <div
            onClick={() => setMobileSheetOpen(false)}
            className="animate-ea-fade-in absolute inset-0 z-35 bg-[#1c1917]/25"
          />
        )}

        <aside
          style={
            isCompactLayout
              ? {
                  transform: mobileSheetOpen
                    ? `translate3d(0, ${Math.max(0, sheetDragY)}px, 0)`
                    : sheetDragY < 0
                      ? `translate3d(0, calc(100% + ${sheetDragY}px), 0)`
                      : 'translate3d(0, 100%, 0)',
                }
              : undefined
          }
          className={
            isCompactLayout
              ? `absolute inset-x-0 bottom-0 z-40 flex h-[76%] flex-col overflow-hidden rounded-t-3xl border-t border-[#e7e0d9] bg-[#f7f3ee] shadow-[0_-12px_36px_-8px_rgba(28,25,23,0.18)] ${
                  isDraggingSheet
                    ? 'transition-none'
                    : 'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'
                } ${!mobileSheetOpen && sheetDragY === 0 ? 'pointer-events-none' : ''}`
              : 'flex shrink-0 flex-col border-l border-[#e7e0d9] bg-[#f7f3ee] lg:w-[376px]'
          }
        >
          {/* Mobile (< lg) Top Pull-Down Handle Bar inside expanded sheet */}
          {isCompactLayout && (
            <div
              onPointerDown={handleSheetPointerDown}
              onPointerMove={handleSheetPointerMove}
              onPointerUp={handleSheetPointerUp}
              onPointerCancel={handleSheetPointerUp}
              className="touch-none flex shrink-0 items-center justify-center bg-white pt-2.5 pb-1 cursor-grab active:cursor-grabbing"
            >
              <span className="h-1.5 w-11 rounded-full bg-[#d6cec6]" />
            </div>
          )}

          <div className="flex shrink-0 items-center justify-between gap-1 border-b border-[#e7e0d9] bg-white px-3 py-2">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'assist', label: t.readerTabAssist, icon: Sparkles },
                  {
                    id: 'connections',
                    label: t.readerTabLinks,
                    count: docManualConnections.length + visibleAutoMatches.length,
                    icon: Compass,
                  },
                  {
                    id: 'notes',
                    label: t.readerTabNotes,
                    count: docAnnotations.length,
                    icon: Bookmark,
                  },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = sideTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSideTab(tab.id)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1c1917] text-white'
                        : 'text-[#57534e] hover:bg-[#f3eeea] hover:text-[#1c1917]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                    {'count' in tab && tab.count > 0 && (
                      <span
                        className={`font-mono text-[10px] ${
                          active ? 'text-stone-300' : 'text-[#9b938b]'
                        }`}
                      >
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {isCompactLayout && (
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                aria-label="Close panel"
                className="rounded-lg p-1.5 text-[#78716c] active:bg-[#f3eeea] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {savedToast && (
            <div className="mx-3 mt-2 flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800">
              <Check className="h-3.5 w-3.5" />
              {savedToast}
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto p-3.5 space-y-3">
            {sideTab === 'assist' && (
              <>
                <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#e7e0d9] bg-white p-1 copilot-card-shadow">
                  {(
                    [
                      { id: 'L1', label: t.readerLevelL1 },
                      { id: 'L2', label: t.readerLevelL2 },
                      { id: 'L3', label: t.readerLevelL3 },
                    ] as const
                  ).map((lvl) => (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => setHelpLevel(lvl.id)}
                      className={`rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        helpLevel === lvl.id
                          ? 'bg-[#1c1917] text-white'
                          : 'text-[#57534e] hover:bg-[#f3eeea]'
                      }`}
                    >
                      {lvl.label}
                    </button>
                  ))}
                </div>

                <div className="rounded-2xl border border-[#e7e0d9] bg-white p-3 copilot-card-shadow space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-medium text-[#6e6760]">
                    <span>{t.readerSelectionLabel}</span>
                    {selectedText && (
                      <button
                        type="button"
                        onClick={() => setSelectedText('')}
                        className="text-[10.5px] text-[#9b938b] hover:text-[#1c1917] cursor-pointer"
                      >
                        {t.readerClear}
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={3}
                    value={selectedText}
                    onChange={(e) => setSelectedText(e.target.value)}
                    placeholder={t.readerSelectionPlaceholder}
                    className="w-full resize-none rounded-xl border border-[#e7e0d9] bg-[#faf6f2] p-2.5 text-xs leading-relaxed text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                  />
                  <input
                    type="text"
                    value={userQuestion}
                    onChange={(e) => setUserQuestion(e.target.value)}
                    placeholder={t.readerQuestionPlaceholder}
                    className="w-full rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-2.5 py-1.5 text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                  />

                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      disabled={isAssisting || isLaunchingApprentice}
                      onClick={() => void handleRunAssist('explain')}
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#1c1917] px-2 py-2 text-[11px] font-medium text-white hover:bg-[#332e2b] disabled:opacity-50 cursor-pointer"
                    >
                      {isAssisting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Lightbulb className="h-3.5 w-3.5 text-amber-300" />
                      )}
                      {t.readerExplainBtn}
                    </button>
                    <button
                      type="button"
                      disabled={isAssisting || isLaunchingApprentice}
                      onClick={() => void handleRunAssist('derivation_check')}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#e7e0d9] bg-white px-2 py-2 text-[11px] font-medium text-[#1c1917] hover:border-[#1c1917] disabled:opacity-50 cursor-pointer"
                    >
                      <Sigma className="h-3.5 w-3.5 text-amber-700" />
                      {t.readerDeriveBtn}
                    </button>
                    <button
                      type="button"
                      disabled={isAssisting || isLaunchingApprentice}
                      onClick={() => void handleRunAssist('bilingual')}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#e7e0d9] bg-white px-2 py-2 text-[11px] font-medium text-[#1c1917] hover:border-[#1c1917] disabled:opacity-50 cursor-pointer"
                    >
                      <Languages className="h-3.5 w-3.5 text-indigo-700" />
                      {t.readerBilingualBtn}
                    </button>
                  </div>
                </div>

                {assistError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    {assistError}
                  </div>
                )}

                {assistResult && (
                  <div className="animate-ea-fade-up rounded-2xl border border-[#e7e0d9] bg-white p-4 copilot-card-shadow space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded bg-amber-50 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-amber-900">
                        {helpLevel}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleSaveAnnotation({
                            quote: selectedText.trim() || assistResult.summary,
                            translation: assistResult.translation ?? undefined,
                            explanation: assistResult.contentMarkdown,
                            note: noteDraft,
                            isTerm: false,
                            addToReview: true,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-[#f3eeea] px-2.5 py-1 text-[10.5px] font-medium text-[#1c1917] hover:bg-[#1c1917] hover:text-white cursor-pointer"
                      >
                        <Bookmark className="h-3 w-3" />
                        {t.readerSaveNoteBtn}
                      </button>
                    </div>

                    <div className="text-xs font-semibold text-[#1c1917]">
                      {assistResult.summary}
                    </div>

                    {assistResult.translation && (
                      <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-3 text-xs leading-relaxed text-indigo-950">
                        <RichStudyText content={assistResult.translation} compact />
                      </div>
                    )}

                    <RichStudyText
                      content={assistResult.contentMarkdown}
                      compact
                      className="text-xs text-[#3f3a36]"
                    />

                    {assistResult.keyTerms.length > 0 && (
                      <div className="space-y-1.5 border-t border-[#f0eae4] pt-2.5">
                        {assistResult.keyTerms.map((term, idx) => (
                          <div
                            key={idx}
                            className="flex items-start justify-between gap-2 rounded-xl bg-[#faf6f2] p-2.5 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-[#1c1917]">
                                {term.term}
                                {term.translation ? ` · ${term.translation}` : ''}
                              </div>
                              <div className="mt-0.5 text-[11px] text-[#6e6760]">
                                {term.definition}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                void handleSaveAnnotation({
                                  quote: term.term,
                                  translation: term.translation,
                                  explanation: term.definition,
                                  note: '',
                                  isTerm: true,
                                  addToReview: true,
                                })
                              }
                              className="shrink-0 rounded-lg border border-[#e7e0d9] bg-white px-2 py-1 text-[10.5px] font-medium text-[#1c1917] hover:border-[#1c1917] cursor-pointer"
                            >
                              {t.readerAddTermBtn}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="rounded-xl bg-[#1c1917] p-3 text-white">
                      <p className="text-xs leading-relaxed text-stone-200">
                        {assistResult.selfCheckQuestion}
                      </p>
                      <button
                        type="button"
                        disabled={isLaunchingApprentice}
                        onClick={() =>
                          void onLaunchApprentice({
                            courseId: activeCourse.id,
                            documentId: activeDoc.id,
                            focusExcerpt: `${selectedText.trim() || activePageText.slice(0, 500)}\n${assistResult.selfCheckQuestion}`,
                            location: currentLocation,
                          })
                        }
                        className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-[11px] font-semibold text-[#1c1917] hover:bg-amber-50 cursor-pointer"
                      >
                        <Brain className="h-3.5 w-3.5" />
                        {t.readerTeachBtn}
                      </button>
                    </div>
                  </div>
                )}

                {selectedText.trim() && (
                  <div className="rounded-2xl border border-[#e7e0d9] bg-white p-3 copilot-card-shadow space-y-2">
                    <input
                      type="text"
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder={t.readerNotePlaceholder}
                      className="w-full rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-2.5 py-1.5 text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        void handleSaveAnnotation({
                          quote: selectedText,
                          note: noteDraft,
                          isTerm: false,
                          addToReview: false,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-[#e7e0d9] bg-[#faf6f2] px-3 py-1.5 text-[11px] font-medium text-[#1c1917] hover:border-[#1c1917] hover:bg-white cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      {t.readerSaveNoteBtn}
                    </button>
                  </div>
                )}
              </>
            )}

            {sideTab === 'connections' && (
              <div className="space-y-2.5">
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setAddingLink((v) => !v);
                      setLinkTargetKey('');
                      setLinkNote('');
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-[#e7e0d9] bg-white px-2.5 py-1 text-[11px] font-medium text-[#1c1917] hover:border-[#1c1917] transition-colors cursor-pointer"
                  >
                    {addingLink ? <X className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                    {addingLink ? t.settingsCancel : t.linkNewBtn}
                  </button>
                </div>

                {addingLink && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!linkTargetKey || !activeDoc || !activeCourse) return;
                      const [targetType, targetId] = linkTargetKey.split('::') as [
                        ConnectionTargetType,
                        string,
                      ];
                      let targetCourseId = activeCourse.id;
                      let targetTitle = '';
                      let targetLocation: string | undefined;

                      if (targetType === 'document') {
                        const doc = linkableDocs.find((d) => d.id === targetId);
                        if (!doc) return;
                        targetCourseId = doc.courseId ?? activeCourse.id;
                        targetTitle = doc.fileName;
                      } else if (targetType === 'session') {
                        const sess = sessions.find((s) => s.id === targetId);
                        if (!sess) return;
                        targetCourseId = sess.courseId ?? activeCourse.id;
                        targetTitle = sess.title;
                      } else if (targetType === 'capture') {
                        const cap = captures.find((c) => c.id === targetId);
                        if (!cap) return;
                        targetCourseId = cap.courseId;
                        targetTitle = cap.title;
                        targetLocation = cap.linkedDocLocation;
                      }

                      await onAddConnection({
                        sourceCourseId: activeCourse.id,
                        sourceDocumentId: activeDoc.id,
                        targetType,
                        targetCourseId,
                        targetId,
                        targetTitle,
                        targetLocation,
                        note: linkNote.trim() || undefined,
                      });
                      setAddingLink(false);
                      setLinkTargetKey('');
                      setLinkNote('');
                    }}
                    className="animate-ea-fade-up rounded-2xl border border-[#e7e0d9] bg-white p-3 copilot-card-shadow space-y-2"
                  >
                    <select
                      required
                      value={linkTargetKey}
                      onChange={(e) => setLinkTargetKey(e.target.value)}
                      className="w-full rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-2.5 py-1.5 text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                    >
                      <option value="">{t.linkTargetPlaceholder}</option>
                      {linkableDocs.length > 0 && (
                        <optgroup label={t.linkGroupDocs}>
                          {linkableDocs.map((d) => (
                            <option key={d.id} value={`document::${d.id}`}>
                              {d.fileName}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {sessions.length > 0 && (
                        <optgroup label={t.linkGroupSessions}>
                          {sessions.map((s) => (
                            <option key={s.id} value={`session::${s.id}`}>
                              {s.title}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {captures.length > 0 && (
                        <optgroup label={t.linkGroupCaptures}>
                          {captures.map((c) => (
                            <option key={c.id} value={`capture::${c.id}`}>
                              {c.title}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                    <input
                      type="text"
                      value={linkNote}
                      onChange={(e) => setLinkNote(e.target.value)}
                      placeholder={t.linkNotePlaceholder}
                      className="w-full rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-2.5 py-1.5 text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setAddingLink(false)}
                        className="rounded-lg px-2.5 py-1 text-[11px] text-[#6e6760] hover:bg-[#f3eeea] cursor-pointer"
                      >
                        {t.settingsCancel}
                      </button>
                      <button
                        type="submit"
                        disabled={!linkTargetKey}
                        className="rounded-lg bg-[#1c1917] px-3 py-1 text-[11px] font-medium text-white hover:bg-[#332e2b] disabled:opacity-45 cursor-pointer"
                      >
                        {t.courseSaveBtn}
                      </button>
                    </div>
                  </form>
                )}

                {docManualConnections.length === 0 && visibleAutoMatches.length === 0 ? (
                  <div className="rounded-2xl border border-[#e7e0d9] bg-white p-6 text-center text-xs text-[#9b938b]">
                    {t.readerEmptyLinks}
                  </div>
                ) : (
                  <>
                    {docManualConnections.map((conn) => {
                      const targetCourseName = courseNameById.get(conn.targetCourseId)?.split('·')[0].trim();
                      const isCross = conn.targetCourseId !== activeCourse.id;
                      return (
                        <div
                          key={conn.id}
                          onClick={() => {
                            if (conn.targetType === 'document') {
                              onSelectDocument(conn.targetId, conn.targetLocation ?? null);
                            } else if (conn.targetType === 'session') {
                              onOpenSession(conn.targetId);
                            } else if (conn.targetType === 'capture') {
                              onInspectCapture(conn.targetId);
                            }
                          }}
                          className="group w-full rounded-2xl border border-[#e7e0d9] bg-white p-3.5 text-left copilot-card-shadow transition-colors hover:border-[#1c1917] cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-0.5 rounded bg-[#1c1917] px-1.5 py-0.5 text-[10px] font-medium text-white">
                                <Link2 className="h-2.5 w-2.5" />
                                {t.linkManualBadge}
                              </span>
                              {isCross && (
                                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                                  {t.readerCrossCourseBadge}
                                </span>
                              )}
                              {targetCourseName && (
                                <span className="rounded bg-[#f3eeea] px-1.5 py-0.5 text-[10px] font-medium text-[#44403c]">
                                  {targetCourseName}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void onDeleteConnection(conn.id);
                                }}
                                title={t.courseDeleteTitle}
                                className="rounded p-1 text-[#9b938b] opacity-70 transition-opacity group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#9b938b]" />
                            </div>
                          </div>
                          <div className="mt-1.5 text-xs font-semibold text-[#1c1917]">
                            {conn.targetTitle}
                          </div>
                          {conn.note && (
                            <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-[#57534e]">
                              {conn.note}
                            </p>
                          )}
                        </div>
                      );
                    })}

                    {visibleAutoMatches.map((m) => {
                      const dismissKey = `${activeDoc.id}::${m.sourceType}:${m.sourceId}:${m.location}`;
                      return (
                        <div
                          key={m.id}
                          onClick={() => handleConnectionClick(m)}
                          className="group w-full rounded-2xl border border-[#e7e0d9] bg-white p-3.5 text-left copilot-card-shadow transition-colors hover:border-[#1c1917] cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {m.isCrossCourse && (
                                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                                  {t.readerCrossCourseBadge}
                                </span>
                              )}
                              <span className="rounded bg-[#f3eeea] px-1.5 py-0.5 text-[10px] font-medium text-[#44403c]">
                                {m.courseName.split('·')[0].trim()}
                              </span>
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDismissAutoConnection(dismissKey);
                                }}
                                title={t.courseDeleteTitle}
                                className="rounded p-1 text-[#9b938b] opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#9b938b]" />
                            </div>
                          </div>
                          <div className="mt-1.5 text-xs font-semibold text-[#1c1917]">{m.title}</div>
                          <p className="mt-1 line-clamp-3 text-[11.5px] leading-relaxed text-[#57534e]">
                            {m.snippet}
                          </p>
                        </div>
                      );
                    })}
                  </>
                )}
              </div>
            )}

            {sideTab === 'notes' && (
              <div className="space-y-2.5">
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      if (!addingNote) {
                        setNewAnnQuote(selectedText.trim());
                        setNewAnnNote('');
                        setNewAnnIsTerm(false);
                      }
                      setAddingNote((v) => !v);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-[#e7e0d9] bg-white px-2.5 py-1 text-[11px] font-medium text-[#1c1917] hover:border-[#1c1917] transition-colors cursor-pointer"
                  >
                    {addingNote ? <X className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                    {addingNote ? t.settingsCancel : t.annotationNewBtn}
                  </button>
                </div>

                {addingNote && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!newAnnQuote.trim()) return;
                      await handleSaveAnnotation({
                        quote: newAnnQuote,
                        note: newAnnNote,
                        isTerm: newAnnIsTerm,
                        addToReview: false,
                      });
                      setAddingNote(false);
                      setNewAnnQuote('');
                      setNewAnnNote('');
                      setNewAnnIsTerm(false);
                    }}
                    className="animate-ea-fade-up rounded-2xl border border-[#e7e0d9] bg-white p-3 copilot-card-shadow space-y-2"
                  >
                    <textarea
                      rows={2}
                      required
                      value={newAnnQuote}
                      onChange={(e) => setNewAnnQuote(e.target.value)}
                      placeholder={t.annotationQuotePlaceholder}
                      className="w-full resize-none rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-2.5 py-1.5 text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                    />
                    <input
                      type="text"
                      value={newAnnNote}
                      onChange={(e) => setNewAnnNote(e.target.value)}
                      placeholder={t.readerNotePlaceholder}
                      className="w-full rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-2.5 py-1.5 text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setNewAnnIsTerm((v) => !v)}
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                          newAnnIsTerm
                            ? 'border-indigo-700 bg-indigo-700 text-white'
                            : 'border-[#e7e0d9] bg-[#faf6f2] text-[#57534e]'
                        }`}
                      >
                        {t.annotationMarkTerm}
                      </button>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setAddingNote(false)}
                          className="rounded-lg px-2.5 py-1 text-[11px] text-[#6e6760] hover:bg-[#f3eeea] cursor-pointer"
                        >
                          {t.settingsCancel}
                        </button>
                        <button
                          type="submit"
                          disabled={!newAnnQuote.trim()}
                          className="rounded-lg bg-[#1c1917] px-3 py-1 text-[11px] font-medium text-white hover:bg-[#332e2b] disabled:opacity-45 cursor-pointer"
                        >
                          {t.courseSaveBtn}
                        </button>
                      </div>
                    </div>
                  </form>
                )}

                {docAnnotations.length === 0 ? (
                  <div className="rounded-2xl border border-[#e7e0d9] bg-white p-6 text-center text-xs text-[#9b938b]">
                    {t.courseEmptyAnnotations}
                  </div>
                ) : (
                  docAnnotations.map((ann) => {
                    const isEditing = editingAnnId === ann.id;
                    if (isEditing) {
                      return (
                        <form
                          key={ann.id}
                          onSubmit={async (e) => {
                            e.preventDefault();
                            if (!editAnnQuote.trim()) return;
                            await onUpdateAnnotation(ann.id, {
                              quote: editAnnQuote.trim(),
                              note: editAnnNote.trim(),
                              isTerm: editAnnIsTerm,
                              kind: editAnnIsTerm ? 'term' : 'note',
                            });
                            setEditingAnnId(null);
                          }}
                          className="rounded-2xl border border-[#1c1917] bg-white p-3.5 copilot-card-shadow space-y-2"
                        >
                          <textarea
                            rows={2}
                            required
                            value={editAnnQuote}
                            onChange={(e) => setEditAnnQuote(e.target.value)}
                            className="w-full resize-none rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-2.5 py-1.5 text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                          />
                          <input
                            type="text"
                            value={editAnnNote}
                            onChange={(e) => setEditAnnNote(e.target.value)}
                            placeholder={t.readerNotePlaceholder}
                            className="w-full rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-2.5 py-1.5 text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                          />
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setEditAnnIsTerm((v) => !v)}
                              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                                editAnnIsTerm
                                  ? 'border-indigo-700 bg-indigo-700 text-white'
                                  : 'border-[#e7e0d9] bg-[#faf6f2] text-[#57534e]'
                              }`}
                            >
                              {t.annotationMarkTerm}
                            </button>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingAnnId(null)}
                                className="rounded-lg px-2.5 py-1 text-[11px] text-[#6e6760] hover:bg-[#f3eeea] cursor-pointer"
                              >
                                {t.settingsCancel}
                              </button>
                              <button
                                type="submit"
                                className="rounded-lg bg-[#1c1917] px-3 py-1 text-[11px] font-medium text-white hover:bg-[#332e2b] cursor-pointer"
                              >
                                {t.courseSaveBtn}
                              </button>
                            </div>
                          </div>
                        </form>
                      );
                    }

                    return (
                      <div
                        key={ann.id}
                        className="group rounded-2xl border border-[#e7e0d9] bg-white p-3.5 copilot-card-shadow space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-[10.5px] text-[#9b938b]">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="truncate">{ann.location}</span>
                            {ann.isTerm && (
                              <span className="shrink-0 rounded bg-indigo-50 px-1.5 py-0.5 font-semibold text-indigo-800">
                                {t.courseTermBadge}
                              </span>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingAnnId(ann.id);
                                setEditAnnQuote(ann.quote);
                                setEditAnnNote(ann.note);
                                setEditAnnIsTerm(ann.isTerm);
                              }}
                              title={t.annotationEditTitle}
                              className="rounded p-1 text-[#9b938b] opacity-70 transition-opacity group-hover:opacity-100 hover:bg-[#f3eeea] hover:text-[#1c1917] cursor-pointer"
                            >
                              <Edit3 className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteAnnotation(ann.id)}
                              title={t.courseDeleteTitle}
                              className="rounded p-1 text-[#9b938b] opacity-70 transition-opacity group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                        <div className="border-l-2 border-[#1c1917] pl-2.5 text-xs font-medium text-[#1c1917]">
                          {ann.quote}
                        </div>
                        {ann.translation && (
                          <div className="text-[11.5px] text-indigo-900">{ann.translation}</div>
                        )}
                        {ann.note && (
                          <div className="rounded-lg bg-amber-50/80 px-2.5 py-1 text-[11px] text-amber-950">
                            {ann.note}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {sketchOpen && (
        <Suspense fallback={null}>
          <SketchPadModal
            open={sketchOpen}
            courseName={activeCourse.name}
            documentTitle={activeDoc.fileName}
            isChecking={isCheckingSketch}
            isLaunchingApprentice={isLaunchingApprentice}
            onClose={() => setSketchOpen(false)}
            onCheckSketch={({ imageDataUrl, helpLevel: level, userNote }) =>
              onCheckSketch({
                courseId: activeCourse.id,
                documentId: activeDoc.id,
                imageDataUrl,
                helpLevel: level,
                userNote,
              })
            }
            onSaveSketch={async ({ imageDataUrl, userNote, diagnosis, launchApprentice }) => {
              const baseName = activeDoc.fileName.replace(/\.(pdf|docx|txt|md)$/i, '');
              const loc =
                activeDoc.fileType === 'pdf'
                  ? lang === 'en'
                    ? `Page ${pdfPage}`
                    : `第 ${pdfPage} 页`
                  : activeDoc.fileName;
              const markdownParts: string[] = [];
              if (userNote) markdownParts.push(userNote);
              if (diagnosis?.contentMarkdown) markdownParts.push(diagnosis.contentMarkdown);
              if (markdownParts.length === 0) {
                markdownParts.push(
                  lang === 'en'
                    ? `Handwritten derivation sketch for ${baseName} (${loc}).`
                    : `「${baseName}」手写推导草稿（${loc}）。`
                );
              }
              await onSaveSketchCapture({
                courseId: activeCourse.id,
                title: `${baseName} · ${t.sketchOpenBtn}`,
                extractedMarkdown: markdownParts.join('\n\n'),
                linkedDocLocation: `${activeDoc.fileName} · ${loc}`,
                mediaDataUrl: imageDataUrl,
                launchApprentice,
              });
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
