import { useEffect, useMemo, useRef, useState } from 'react';
import { Brain, CheckCircle2, Eye, Layers, Trash2, X } from 'lucide-react';
import {
  isCardDue,
  type Course,
  type ReviewCard,
  type ReviewQuality,
} from '@core/index.js';
import { useI18n } from '../../i18n/index.js';
import { RichStudyText } from '../RichText/RichStudyText.js';

interface ReviewCenterDrawerProps {
  open: boolean;
  courses: Course[];
  reviewCards: ReviewCard[];
  onClose: () => void;
  onGradeCard: (cardId: string, quality: ReviewQuality) => Promise<void>;
  onDeleteCard: (cardId: string) => Promise<void>;
  onReviewWithApprentice: (courseId: string, prompt: string) => void;
}

const DAY_MS = 86_400_000;

export function ReviewCenterDrawer({
  open,
  courses,
  reviewCards,
  onClose,
  onGradeCard,
  onDeleteCard,
  onReviewWithApprentice,
}: ReviewCenterDrawerProps) {
  const { t } = useI18n();
  const [rendered, setRendered] = useState(open);
  const [isClosing, setIsClosing] = useState(false);
  const [tab, setTab] = useState<'due' | 'all'>('due');
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [focusedCardId, setFocusedCardId] = useState<string | null>(null);
  const [showAnswer, setShowAnswer] = useState(false);
  const prevOpenRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);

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
    } else if (!open && wasOpen) {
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
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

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
  }, [activeCard?.id]);

  if (!rendered) return null;

  const formatDueLabel = (card: ReviewCard) => {
    if (isCardDue(card)) return t.reviewDueNow;
    const diffDays = Math.max(1, Math.ceil((card.nextReviewAt - Date.now()) / DAY_MS));
    return t.reviewInDays(diffDays);
  };

  const handleGrade = async (quality: ReviewQuality) => {
    if (!activeCard) return;
    const currentId = activeCard.id;
    setShowAnswer(false);
    await onGradeCard(currentId, quality);
    if (focusedCardId === currentId) {
      setFocusedCardId(null);
    }
  };

  const handleDelete = async (cardId: string) => {
    await onDeleteCard(cardId);
    if (focusedCardId === cardId) {
      setFocusedCardId(null);
    }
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
        <div className="pt-safe flex shrink-0 items-center justify-between border-b border-[#e7e0d9] bg-white px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-amber-600" />
            <h3 className="text-sm font-semibold text-[#1c1917]">{t.reviewCenterTitle}</h3>
            {dueCards.length > 0 && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                {dueCards.length}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.chatCloseTip}
            className="rounded-full p-1.5 text-[#78716c] hover:bg-[#f3eeea] hover:text-[#1c1917] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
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
          {!activeCard ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#dfd8d0] bg-white/60 px-6 py-12 text-center">
              <CheckCircle2 className="h-7 w-7 text-emerald-600/80" strokeWidth={1.6} />
              <p className="text-xs font-medium text-[#57534e]">
                {tab === 'due' ? t.reviewEmptyDue : t.reviewEmptyAll}
              </p>
            </div>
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
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                    isCardDue(activeCard)
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-[#f3eeea] text-[#6e6760]'
                  }`}
                >
                  {formatDueLabel(activeCard)}
                </span>
              </div>

              {/* Front Prompt */}
              <div className="text-sm leading-relaxed text-[#1c1917]">
                <RichStudyText content={activeCard.frontPrompt} compact />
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
                  <div className="rounded-xl bg-[#faf6f2] p-3 text-[13px] leading-relaxed text-[#292524]">
                    <RichStudyText content={activeCard.backReference} compact />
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
