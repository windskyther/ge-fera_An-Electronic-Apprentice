import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  Brain,
  CheckCircle2,
  Flame,
  Layers,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  computeStudyAnalytics,
  type Course,
  type ReferenceDocument,
  type ReviewCard,
  type StudyAnnotation,
  type StudyCapture,
} from '@core/index.js';
import { useI18n } from '../../i18n/index.js';
import type { HomeConversation, StudySession } from '../../store/db.js';

export interface StudyAnalyticsPanelProps {
  courses: Course[];
  documents: ReferenceDocument[];
  annotations: StudyAnnotation[];
  captures: StudyCapture[];
  sessions: StudySession[];
  reviewCards: ReviewCard[];
  conversations: HomeConversation[];
  onSelectCourse: (courseId: string) => void;
  onOpenSession: (sessionId: string) => void;
}

interface StudyAnalyticsModalProps extends StudyAnalyticsPanelProps {
  open: boolean;
  onClose: () => void;
}

const LIGHT_LEVEL_COLORS = ['#efeae4', '#fde68a', '#fbbf24', '#d97706', '#92400e'];
const DARK_LEVEL_COLORS = ['#2b2723', '#5c4119', '#8c5a18', '#c27112', '#f59e0b'];

export function StudyAnalyticsPanel({
  courses,
  documents,
  annotations,
  captures,
  sessions,
  reviewCards,
  conversations,
  onSelectCourse,
  onOpenSession,
}: StudyAnalyticsPanelProps) {
  const { t } = useI18n();
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const syncTheme = () => {
      setIsDark(document.documentElement.classList.contains('dark'));
    };
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  const analytics = useMemo(
    () =>
      computeStudyAnalytics({
        courses,
        documents,
        annotations,
        captures,
        sessions,
        reviewCards,
        conversations,
      }),
    [courses, documents, annotations, captures, sessions, reviewCards, conversations]
  );

  const palette = isDark ? DARK_LEVEL_COLORS : LIGHT_LEVEL_COLORS;
  const cols = 12;
  const rows = 7;
  const cell = 13;
  const gap = 3;
  const svgW = cols * (cell + gap) - gap;
  const svgH = rows * (cell + gap) - gap;

  return (
    <div className="space-y-4">
      {/* 4 Metric Tiles */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-2xl border border-[#e7e0d9] bg-white p-3.5 copilot-card-shadow">
          <div className="flex items-center gap-1.5 text-[11px] text-[#78716c]">
            <Flame className="h-3.5 w-3.5 text-amber-600" />
            {t.analyticsStreakLabel}
          </div>
          <div className="mt-1 font-mono text-lg font-semibold text-[#1c1917]">
            {analytics.currentStreakDays}d
          </div>
        </div>

        <div className="rounded-2xl border border-[#e7e0d9] bg-white p-3.5 copilot-card-shadow">
          <div className="flex items-center gap-1.5 text-[11px] text-[#78716c]">
            <Brain className="h-3.5 w-3.5 text-teal-600" />
            {t.analyticsKnowledgeLabel}
          </div>
          <div className="mt-1 font-mono text-lg font-semibold text-[#1c1917]">
            {analytics.totalConcepts}/{analytics.totalRules}
          </div>
        </div>

        <div className="rounded-2xl border border-[#e7e0d9] bg-white p-3.5 copilot-card-shadow">
          <div className="flex items-center gap-1.5 text-[11px] text-[#78716c]">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            {t.analyticsFixedLabel}
          </div>
          <div className="mt-1 font-mono text-lg font-semibold text-[#1c1917]">
            {analytics.fixedMisconceptionsCount}
          </div>
        </div>

        <div className="rounded-2xl border border-[#e7e0d9] bg-white p-3.5 copilot-card-shadow">
          <div className="flex items-center gap-1.5 text-[11px] text-[#78716c]">
            <Layers className="h-3.5 w-3.5 text-rose-600" />
            {t.analyticsCardsLabel}
          </div>
          <div className="mt-1 font-mono text-lg font-semibold text-[#1c1917]">
            {analytics.masteredCardsCount}
          </div>
        </div>
      </div>

      {/* 12-Week SVG Activity Heatmap */}
      <div className="rounded-2xl border border-[#e7e0d9] bg-white p-4 copilot-card-shadow space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#1c1917]">{t.analyticsHeatmapTitle}</span>
          <div className="flex items-center gap-1">
            {palette.map((c, idx) => (
              <span
                key={idx}
                className="h-2.5 w-2.5 rounded-[3px]"
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </div>
        <div className="overflow-x-auto pb-1">
          <svg
            width={svgW}
            height={svgH}
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="block max-w-full"
          >
            {analytics.heatmapDays.map((day, i) => {
              const col = Math.floor(i / rows);
              const row = i % rows;
              return (
                <rect
                  key={day.dateKey}
                  x={col * (cell + gap)}
                  y={row * (cell + gap)}
                  width={cell}
                  height={cell}
                  rx={3}
                  fill={palette[day.level]}
                >
                  <title>{t.analyticsHeatmapTooltip(day.dateKey, day.count)}</title>
                </rect>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Course Mastery Bars */}
      {analytics.courseMastery.length > 0 && (
        <div className="rounded-2xl border border-[#e7e0d9] bg-white p-4 copilot-card-shadow space-y-2.5">
          <div className="text-xs font-semibold text-[#1c1917]">
            {t.analyticsCourseProgress}
          </div>
          <div className="space-y-2">
            {analytics.courseMastery.map((item) => (
              <button
                key={item.courseId}
                type="button"
                onClick={() => onSelectCourse(item.courseId)}
                className="group w-full space-y-1 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-[#faf6f2] cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: item.accentColor }}
                    />
                    <span className="truncate font-medium text-[#1c1917]">
                      {item.courseName}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-[#6e6760]">
                    {item.avgMastery}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#efeae4]">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.max(item.avgMastery, item.sessionCount > 0 ? 4 : 0)}%`,
                      backgroundColor: item.accentColor,
                    }}
                  />
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Recent Exam Breakthroughs */}
      <div className="rounded-2xl border border-[#e7e0d9] bg-white p-4 copilot-card-shadow space-y-2.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1c1917]">
          <TrendingUp className="h-3.5 w-3.5 text-emerald-600" />
          {t.analyticsBreakthroughs}
        </div>
        {analytics.recentBreakthroughs.length === 0 ? (
          <p className="text-xs text-[#9b938b]">{t.analyticsNoBreakthroughs}</p>
        ) : (
          <div className="space-y-1.5">
            {analytics.recentBreakthroughs.map((bt) => (
              <button
                key={bt.id}
                type="button"
                onClick={() => onOpenSession(bt.sessionId)}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#efeae4] bg-[#faf6f2] px-3 py-2 text-left transition-colors hover:border-[#1c1917] cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-[#1c1917]">
                    {bt.sessionTitle}
                  </div>
                  <div className="truncate text-[11px] text-[#6e6760]">
                    {bt.fixedSummary || bt.questionPrompt}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-emerald-900">
                    {bt.prevScore} → {bt.nextScore}
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5 text-[#9b938b]" />
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function StudyAnalyticsModal({
  open,
  courses,
  documents,
  annotations,
  captures,
  sessions,
  reviewCards,
  conversations,
  onClose,
  onSelectCourse,
  onOpenSession,
}: StudyAnalyticsModalProps) {
  const { t } = useI18n();
  const [rendered, setRendered] = useState(open);
  const [isClosing, setIsClosing] = useState(false);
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
    } else if (!open && wasOpen) {
      setIsClosing(true);
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        setRendered(false);
        setIsClosing(false);
      }, 210);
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

  if (!rendered) return null;

  return (
    <div
      onClick={onClose}
      className={`fixed inset-0 z-50 flex items-center justify-center bg-[#1c1917]/35 p-3 sm:p-5 backdrop-blur-xs ${
        isClosing ? 'animate-gf-backdrop-out pointer-events-none' : 'animate-ea-fade-in'
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[#e7e0d9] bg-[#faf6f2] shadow-2xl ${
          isClosing ? 'animate-ea-modal-out' : 'animate-ea-modal'
        }`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[#e7e0d9] bg-white px-5 py-3.5">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-amber-600" />
            <h3 className="text-sm font-semibold text-[#1c1917]">{t.analyticsTitle}</h3>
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

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          <StudyAnalyticsPanel
            courses={courses}
            documents={documents}
            annotations={annotations}
            captures={captures}
            sessions={sessions}
            reviewCards={reviewCards}
            conversations={conversations}
            onSelectCourse={(id) => {
              onSelectCourse(id);
              onClose();
            }}
            onOpenSession={(id) => {
              onOpenSession(id);
              onClose();
            }}
          />
        </div>
      </div>
    </div>
  );
}
