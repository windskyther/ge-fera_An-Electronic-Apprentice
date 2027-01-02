import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Brain,
  CheckCircle2,
  Download,
  Eye,
  Layers,
  Pencil,
  Plus,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  exportReviewCardsToAnkiCsv,
  isCardDue,
  parseReviewCardsFromCsv,
  type Course,
  type ReviewCard,
  type ReviewQuality,
} from '@core/index.js';
import { useI18n } from '../../i18n/index.js';
import {
  isSpeechSynthesisSupported,
  speakText,
  stopSpeaking,
} from '../../platform/speech.js';
import { RichStudyText } from '../RichText/RichStudyText.js';

interface ReviewCenterDrawerProps {
  open: boolean;
  courses: Course[];
  reviewCards: ReviewCard[];
  ttsVoiceURI?: string;
  ttsRate?: number;
  onClose: () => void;
  onGradeCard: (cardId: string, quality: ReviewQuality) => Promise<void>;
  onDeleteCard: (cardId: string) => Promise<void>;
  onAddCard?: (params: {
    courseId: string;
    frontPrompt: string;
    backReference: string;
  }) => Promise<void>;
  onUpdateCard?: (
    cardId: string,
    patch: { courseId?: string; frontPrompt?: string; backReference?: string }
  ) => Promise<void>;
  onImportCards?: (
    cards: Array<{ courseId: string; frontPrompt: string; backReference: string }>
  ) => Promise<number>;
  onReviewWithApprentice: (courseId: string, prompt: string) => void;
}

const DAY_MS = 86_400_000;

export function ReviewCenterDrawer({
  open,
  courses,
  reviewCards,
  ttsVoiceURI,
  ttsRate,
  onClose,
  onGradeCard,
  onDeleteCard,
  onAddCard,
  onUpdateCard,
  onImportCards,
  onReviewWithApprentice,
}: ReviewCenterDrawerProps) {
  const { lang, t } = useI18n();
  const [rendered, setRendered] = useState(open);
  const [isClosing, setIsClosing] = useState(false);
  const [tab, setTab] = useState<'due' | 'all'>('due');
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [focusedCardId, setFocusedCardId] = useState<string | null>(null);
  const [showAnswer, setShowAnswer] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [importFeedback, setImportFeedback] = useState<{ ok: boolean; message: string } | null>(
    null
  );

  // Create / Edit inline form states
  const [creating, setCreating] = useState(false);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [formCourseId, setFormCourseId] = useState<string>(courses[0]?.id ?? '');
  const [formFront, setFormFront] = useState('');
  const [formBack, setFormBack] = useState('');
  const [formBusy, setFormBusy] = useState(false);

  const prevOpenRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (open && !wasOpen) {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      setIsClosing(false);
      setRendered(true);
      setShowAnswer(false);
      setCreating(false);
      setEditingCardId(null);
    } else if (!open && wasOpen) {
      stopSpeaking();
      setIsClosing(true);
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        setRendered(false);
        setIsClosing(false);
      }, 240);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      stopSpeaking();
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
      if (feedbackTimerRef.current !== null) window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const courseMap = useMemo(() => {
    return new Map(courses.map((c) => [c.id, c]));
  }, [courses]);

  const courseFiltered = useMemo(() => {
    if (courseFilter === 'all') return reviewCards;
    return reviewCards.filter((c) => c.courseId === courseFilter);
  }, [reviewCards, courseFilter]);

  const dueCards = useMemo(() => {
    return [...courseFiltered]
      .filter((c) => isCardDue(c))
      .sort((a, b) => a.nextReviewAt - b.nextReviewAt);
  }, [courseFiltered]);

  const allSortedCards = useMemo(() => {
    return [...courseFiltered].sort((a, b) => a.nextReviewAt - b.nextReviewAt);
  }, [courseFiltered]);

  const listCards = tab === 'due' ? dueCards : allSortedCards;

  const activeCard = useMemo(() => {
    if (listCards.length === 0) return null;
    if (focusedCardId) {
      const hit = listCards.find((c) => c.id === focusedCardId);
      if (hit) return hit;
    }
    return listCards[0];
  }, [listCards, focusedCardId]);

  useEffect(() => {
    setShowAnswer(false);
    setEditingCardId(null);
  }, [activeCard?.id]);

  // Auto-read visible card side when Audio Study mode is enabled
  useEffect(() => {
    if (!open || !autoSpeak || !activeCard || creating || editingCardId) return;
    const text = showAnswer ? activeCard.backReference : activeCard.frontPrompt;
    speakText(text, lang, { voiceURI: ttsVoiceURI, rate: ttsRate });
  }, [open, autoSpeak, activeCard?.id, showAnswer, creating, editingCardId, lang, ttsVoiceURI, ttsRate]);

  const handleGrade = async (quality: ReviewQuality) => {
    if (!activeCard) return;
    const currentId = activeCard.id;
    setShowAnswer(false);
    await onGradeCard(currentId, quality);
    if (focusedCardId === currentId) {
      setFocusedCardId(null);
    }
  };

  // Keyboard shortcuts: Escape close, Space flip, 1/2/3 grade
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (creating) {
          setCreating(false);
          return;
        }
        if (editingCardId) {
          setEditingCardId(null);
          return;
        }
        onClose();
        return;
      }

      if (creating || editingCardId || !activeCard) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }

      if (e.code === 'Space' && !showAnswer) {
        e.preventDefault();
        setShowAnswer(true);
      } else if (showAnswer && e.key === '1') {
        e.preventDefault();
        void handleGrade(1);
      } else if (showAnswer && e.key === '2') {
        e.preventDefault();
        void handleGrade(4);
      } else if (showAnswer && e.key === '3') {
        e.preventDefault();
        void handleGrade(5);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, creating, editingCardId, activeCard, showAnswer]);

  if (!rendered) return null;

  const formatDueLabel = (card: ReviewCard) => {
    if (isCardDue(card)) return t.reviewDueNow;
    const diffDays = Math.max(1, Math.ceil((card.nextReviewAt - Date.now()) / DAY_MS));
    return t.reviewInDays(diffDays);
  };

  const handleDelete = async (cardId: string) => {
    await onDeleteCard(cardId);
    if (focusedCardId === cardId) {
      setFocusedCardId(null);
    }
  };

  const openCreateForm = () => {
    setEditingCardId(null);
    setCreating(true);
    setFormCourseId(courseFilter !== 'all' ? courseFilter : courses[0]?.id ?? '');
    setFormFront('');
    setFormBack('');
  };

  const openEditForm = (card: ReviewCard) => {
    setCreating(false);
    setEditingCardId(card.id);
    setFormCourseId(card.courseId);
    setFormFront(card.frontPrompt);
    setFormBack(card.backReference);
  };

  const handleSaveCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddCard || !formCourseId || !formFront.trim() || !formBack.trim() || formBusy) return;
    setFormBusy(true);
    try {
      await onAddCard({
        courseId: formCourseId,
        frontPrompt: formFront.trim(),
        backReference: formBack.trim(),
      });
      setCreating(false);
      setFormFront('');
      setFormBack('');
      setTab('all');
    } finally {
      setFormBusy(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !onUpdateCard ||
      !editingCardId ||
      !formFront.trim() ||
      !formBack.trim() ||
      formBusy
    ) {
      return;
    }
    setFormBusy(true);
    try {
      await onUpdateCard(editingCardId, {
        courseId: formCourseId || undefined,
        frontPrompt: formFront.trim(),
        backReference: formBack.trim(),
      });
      setEditingCardId(null);
    } finally {
      setFormBusy(false);
    }
  };

  const handleExportAnki = () => {
    const cardsToExport = listCards.length > 0 ? listCards : reviewCards;
    if (cardsToExport.length === 0) return;
    const csv = exportReviewCardsToAnkiCsv(cardsToExport, courses);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(
      d.getDate()
    ).padStart(2, '0')}`;
    const a = document.createElement('a');
    a.href = url;
    a.download = `ge-fera-anki-${stamp}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const flashImportFeedback = (ok: boolean, message: string) => {
    setImportFeedback({ ok, message });
    if (feedbackTimerRef.current !== null) window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => {
      feedbackTimerRef.current = null;
      setImportFeedback(null);
    }, 3500);
  };

  const handleImportCsvFiles = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || !onImportCards || courses.length === 0) return;
    try {
      const raw = await file.text();
      const parsed = parseReviewCardsFromCsv(raw);
      if (parsed.length === 0) {
        flashImportFeedback(false, t.reviewImportEmpty);
        return;
      }
      const fallbackCourseId = courseFilter !== 'all' ? courseFilter : courses[0].id;
      const mapped = parsed.map((row) => {
        const hint = row.courseHint?.trim().toLowerCase();
        const matched = hint
          ? courses.find((c) => c.name.trim().toLowerCase() === hint)
          : undefined;
        return {
          courseId: matched?.id ?? fallbackCourseId,
          frontPrompt: row.frontPrompt,
          backReference: row.backReference,
        };
      });
      const count = await onImportCards(mapped);
      flashImportFeedback(count > 0, t.reviewImportedToast(count));
      if (count > 0) {
        setTab('due');
        setFocusedCardId(null);
      }
    } catch {
      flashImportFeedback(false, t.reviewImportEmpty);
    }
  };

  const speakCurrentSide = (text: string) => {
    speakText(text, lang, { voiceURI: ttsVoiceURI, rate: ttsRate });
  };

  return (
    <div
      onClick={onClose}
      className={`fixed inset-0 z-50 flex justify-end bg-[#1c1917]/25 backdrop-blur-[1px] ${
        isClosing ? 'animate-gf-backdrop-out pointer-events-none' : 'animate-ea-fade-in'
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex h-full w-full max-w-[440px] flex-col border-l border-[#e7e0d9] bg-[#faf6f2] shadow-2xl ${
          isClosing ? 'animate-gf-drawer-out-right' : 'animate-gf-drawer-right'
        }`}
      >
        {/* Header */}
        <div className="pt-safe flex shrink-0 items-center justify-between gap-2 border-b border-[#e7e0d9] bg-white px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-amber-600" />
            <h3 className="text-sm font-semibold text-[#1c1917]">{t.reviewCenterTitle}</h3>
            {dueCards.length > 0 && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                {dueCards.length}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            {isSpeechSynthesisSupported() && (
              <button
                type="button"
                onClick={() => {
                  const next = !autoSpeak;
                  setAutoSpeak(next);
                  if (!next) {
                    stopSpeaking();
                  } else if (activeCard && !creating && !editingCardId) {
                    speakCurrentSide(showAnswer ? activeCard.backReference : activeCard.frontPrompt);
                  }
                }}
                title={autoSpeak ? t.reviewAutoSpeakOn : t.reviewAutoSpeakOff}
                aria-label={autoSpeak ? t.reviewAutoSpeakOn : t.reviewAutoSpeakOff}
                aria-pressed={autoSpeak}
                className={`rounded-full p-1.5 transition-colors cursor-pointer ${
                  autoSpeak
                    ? 'bg-[#1c1917] text-white'
                    : 'text-[#78716c] hover:bg-[#f3eeea] hover:text-[#1c1917]'
                }`}
              >
                {autoSpeak ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>
            )}
            {onAddCard && courses.length > 0 && (
              <button
                type="button"
                onClick={openCreateForm}
                title={t.reviewAddCard}
                aria-label={t.reviewAddCard}
                className={`rounded-full p-1.5 transition-colors cursor-pointer ${
                  creating
                    ? 'bg-[#1c1917] text-white'
                    : 'text-[#78716c] hover:bg-[#f3eeea] hover:text-[#1c1917]'
                }`}
              >
                <Plus className="h-4 w-4" />
              </button>
            )}
            {onImportCards && courses.length > 0 && (
              <>
                <input
                  ref={csvInputRef}
                  type="file"
                  accept=".csv,.tsv,.txt,text/csv,text/plain"
                  onChange={(e) => {
                    void handleImportCsvFiles(e.target.files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => csvInputRef.current?.click()}
                  title={t.reviewImportCsv}
                  aria-label={t.reviewImportCsv}
                  className="rounded-full p-1.5 text-[#78716c] hover:bg-[#f3eeea] hover:text-[#1c1917] cursor-pointer"
                >
                  <Upload className="h-4 w-4" />
                </button>
              </>
            )}
            <button
              type="button"
              disabled={reviewCards.length === 0}
              onClick={handleExportAnki}
              title={t.reviewExportAnki}
              aria-label={t.reviewExportAnki}
              className="rounded-full p-1.5 text-[#78716c] hover:bg-[#f3eeea] hover:text-[#1c1917] disabled:opacity-35 cursor-pointer"
            >
              <Download className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.chatCloseTip}
              className="rounded-full p-1.5 text-[#78716c] hover:bg-[#f3eeea] hover:text-[#1c1917] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tabs & Course Filter */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#e7e0d9] bg-[#f7f3ee] px-4 py-2.5">
          <div className="flex items-center gap-1 rounded-xl border border-[#e7e0d9] bg-white p-0.5">
            {(
              [
                { id: 'due' as const, label: t.reviewTabDue, count: dueCards.length },
                { id: 'all' as const, label: t.reviewTabAll, count: allSortedCards.length },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setFocusedCardId(null);
                  setShowAnswer(false);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  tab === item.id
                    ? 'bg-[#1c1917] text-white'
                    : 'text-[#6e6760] hover:bg-[#f3eeea] hover:text-[#1c1917]'
                }`}
              >
                <span>{item.label}</span>
                <span
                  className={`text-[10px] ${
                    tab === item.id ? 'text-white/75' : 'text-[#9b938b]'
                  }`}
                >
                  {item.count}
                </span>
              </button>
            ))}
          </div>

          <select
            value={courseFilter}
            onChange={(e) => {
              setCourseFilter(e.target.value);
              setFocusedCardId(null);
            }}
            className="max-w-[155px] truncate rounded-xl border border-[#e7e0d9] bg-white px-2.5 py-1.5 text-xs text-[#44403c] focus:border-[#1c1917] focus:outline-none cursor-pointer"
          >
            <option value="all">{t.reviewAllCourses}</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.name}
              </option>
            ))}
          </select>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-4">
          {importFeedback && (
            <div
              className={`animate-ea-fade-in rounded-xl border px-3 py-2 text-xs ${
                importFeedback.ok
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                  : 'border-rose-200 bg-rose-50/70 text-rose-900'
              }`}
            >
              {importFeedback.message}
            </div>
          )}

          {/* Inline Create Card Form */}
          {creating && (
            <form
              onSubmit={(e) => void handleSaveCreate(e)}
              className="animate-ea-fade-in rounded-2xl border border-[#1c1917]/25 bg-white p-4 copilot-card-shadow space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#1c1917]">{t.reviewAddCard}</span>
                <select
                  value={formCourseId}
                  onChange={(e) => setFormCourseId(e.target.value)}
                  className="max-w-[160px] truncate rounded-lg border border-[#e7e0d9] bg-[#faf6f2] px-2 py-1 text-[11px] text-[#44403c] focus:border-[#1c1917] focus:outline-none"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                rows={2}
                required
                autoFocus
                value={formFront}
                onChange={(e) => setFormFront(e.target.value)}
                placeholder={t.reviewFrontPlaceholder}
                className="w-full resize-none rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3 py-2 text-xs text-[#1c1917] placeholder:text-[#9b938b] focus:border-[#1c1917] focus:bg-white focus:outline-none"
              />
              <textarea
                rows={3}
                required
                value={formBack}
                onChange={(e) => setFormBack(e.target.value)}
                placeholder={t.reviewBackPlaceholder}
                className="w-full resize-none rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3 py-2 text-xs text-[#1c1917] placeholder:text-[#9b938b] focus:border-[#1c1917] focus:bg-white focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreating(false)}
                  className="rounded-full px-3 py-1 text-xs text-[#6e6760] hover:bg-[#f3eeea] cursor-pointer"
                >
                  {t.settingsCancel}
                </button>
                <button
                  type="submit"
                  disabled={formBusy || !formFront.trim() || !formBack.trim()}
                  className="rounded-full bg-[#1c1917] px-4 py-1 text-xs font-medium text-white hover:bg-[#332e2b] disabled:opacity-45 cursor-pointer"
                >
                  {t.courseSaveBtn}
                </button>
              </div>
            </form>
          )}

          {!activeCard ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#dfd8d0] bg-white/60 px-6 py-12 text-center">
              <CheckCircle2 className="h-7 w-7 text-emerald-600/80" strokeWidth={1.6} />
              <p className="text-xs font-medium text-[#57534e]">
                {tab === 'due' ? t.reviewEmptyDue : t.reviewEmptyAll}
              </p>
            </div>
          ) : editingCardId === activeCard.id ? (
            <form
              onSubmit={(e) => void handleSaveEdit(e)}
              className="animate-ea-fade-in rounded-2xl border border-[#1c1917]/25 bg-white p-4 copilot-card-shadow space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#1c1917]">{t.reviewEditCard}</span>
                <select
                  value={formCourseId}
                  onChange={(e) => setFormCourseId(e.target.value)}
                  className="max-w-[160px] truncate rounded-lg border border-[#e7e0d9] bg-[#faf6f2] px-2 py-1 text-[11px] text-[#44403c] focus:border-[#1c1917] focus:outline-none"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                rows={2}
                required
                autoFocus
                value={formFront}
                onChange={(e) => setFormFront(e.target.value)}
                placeholder={t.reviewFrontPlaceholder}
                className="w-full resize-none rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3 py-2 text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
              />
              <textarea
                rows={3}
                required
                value={formBack}
                onChange={(e) => setFormBack(e.target.value)}
                placeholder={t.reviewBackPlaceholder}
                className="w-full resize-none rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3 py-2 text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingCardId(null)}
                  className="rounded-full px-3 py-1 text-xs text-[#6e6760] hover:bg-[#f3eeea] cursor-pointer"
                >
                  {t.settingsCancel}
                </button>
                <button
                  type="submit"
                  disabled={formBusy || !formFront.trim() || !formBack.trim()}
                  className="rounded-full bg-[#1c1917] px-4 py-1 text-xs font-medium text-white hover:bg-[#332e2b] disabled:opacity-45 cursor-pointer"
                >
                  {t.courseSaveBtn}
                </button>
              </div>
            </form>
          ) : (
            <div className="rounded-2xl border border-[#e7e0d9] bg-white p-4 copilot-card-shadow space-y-3.5">
              {/* Card metadata */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{
                      backgroundColor: courseMap.get(activeCard.courseId)?.accentColor ?? '#b45309',
                    }}
                  />
                  <span className="truncate text-[11px] font-medium text-[#57534e]">
                    {courseMap.get(activeCard.courseId)?.name ?? ''}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {onUpdateCard && (
                    <button
                      type="button"
                      onClick={() => openEditForm(activeCard)}
                      title={t.reviewEditCard}
                      aria-label={t.reviewEditCard}
                      className="rounded-md p-1 text-[#9b938b] hover:bg-[#f3eeea] hover:text-[#1c1917] cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      isCardDue(activeCard)
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-[#f3eeea] text-[#6e6760]'
                    }`}
                  >
                    {formatDueLabel(activeCard)}
                  </span>
                </div>
              </div>

              {/* Front Prompt */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1 text-sm leading-relaxed text-[#1c1917]">
                  <RichStudyText content={activeCard.frontPrompt} compact />
                </div>
                {isSpeechSynthesisSupported() && (
                  <button
                    type="button"
                    onClick={() => speakCurrentSide(activeCard.frontPrompt)}
                    title={t.reviewSpeakSide}
                    aria-label={t.reviewSpeakSide}
                    className="mt-0.5 shrink-0 rounded-md p-1 text-[#9b938b] hover:bg-[#f3eeea] hover:text-[#1c1917] cursor-pointer"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Back Answer / Actions */}
              {!showAnswer ? (
                <button
                  type="button"
                  onClick={() => setShowAnswer(true)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-4 py-2.5 text-xs font-medium text-[#1c1917] transition-colors hover:border-[#1c1917] hover:bg-[#f3eeea] cursor-pointer"
                >
                  <Eye className="h-3.5 w-3.5" />
                  {t.reviewShowAnswer}
                </button>
              ) : (
                <div className="animate-ea-fade-in space-y-3 border-t border-[#efeae4] pt-3">
                  <div className="relative rounded-xl bg-[#faf6f2] p-3 pr-9 text-[13px] leading-relaxed text-[#292524]">
                    <RichStudyText content={activeCard.backReference} compact />
                    {isSpeechSynthesisSupported() && (
                      <button
                        type="button"
                        onClick={() => speakCurrentSide(activeCard.backReference)}
                        title={t.reviewSpeakSide}
                        aria-label={t.reviewSpeakSide}
                        className="absolute right-2 top-2 rounded-md p-1 text-[#9b938b] hover:bg-[#efeae4] hover:text-[#1c1917] cursor-pointer"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleGrade(1)}
                      className="rounded-xl border border-rose-200 bg-rose-50/70 py-2 text-xs font-medium text-rose-800 transition-colors hover:bg-rose-100 cursor-pointer"
                    >
                      {t.reviewAgain}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleGrade(4)}
                      className="rounded-xl border border-amber-200 bg-amber-50/70 py-2 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-100 cursor-pointer"
                    >
                      {t.reviewGood}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleGrade(5)}
                      className="rounded-xl border border-emerald-200 bg-emerald-50/70 py-2 text-xs font-medium text-emerald-900 transition-colors hover:bg-emerald-100 cursor-pointer"
                    >
                      {t.reviewEasy}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onReviewWithApprentice(activeCard.courseId, activeCard.frontPrompt);
                      onClose();
                    }}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1c1917] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#332e2b] cursor-pointer"
                  >
                    <Brain className="h-3.5 w-3.5 text-amber-300" />
                    {t.reviewTeachApprentice}
                  </button>
                </div>
              )}

              <div className="hidden text-center text-[10px] text-[#9b938b] md:block">
                {t.reviewKeyboardHint}
              </div>
            </div>
          )}

          {/* Compact Queue List */}
          {listCards.length > 0 && (
            <div className="space-y-1.5">
              {listCards.map((card) => {
                const isFocused = activeCard?.id === card.id;
                const due = isCardDue(card);
                const course = courseMap.get(card.courseId);
                return (
                  <div
                    key={card.id}
                    onClick={() => {
                      setFocusedCardId(card.id);
                      setShowAnswer(false);
                    }}
                    className={`group flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition-colors cursor-pointer ${
                      isFocused
                        ? 'border-[#1c1917] bg-white'
                        : 'border-[#e7e0d9] bg-white/75 hover:bg-white'
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: course?.accentColor ?? '#b45309' }}
                      />
                      <span className="min-w-0 flex-1 truncate text-xs text-[#292524]">
                        {card.frontPrompt.replace(/\s+/g, ' ').trim()}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <span
                        className={`text-[10.5px] font-medium ${
                          due ? 'text-amber-700' : 'text-[#9b938b]'
                        }`}
                      >
                        {formatDueLabel(card)}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDelete(card.id);
                        }}
                        title={t.reviewDeleteCard}
                        aria-label={t.reviewDeleteCard}
                        className="rounded-md p-1 text-[#9b938b] opacity-70 transition-opacity hover:bg-rose-50 hover:text-rose-600 md:opacity-0 md:group-hover:opacity-100 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
