import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Brain,
  CheckCircle2,
  GraduationCap,
  Loader2,
  Play,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  buildCourseCompositeBrain,
  type Course,
  type ExamQuestion,
} from '@core/index.js';
import { useI18n } from '../../i18n/index.js';
import type { StudySession } from '../../store/db.js';
import type { CourseExamItemResult } from '../../store/useAppStore.js';

interface CourseExamModalProps {
  open: boolean;
  course: Course;
  sessions: StudySession[];
  onClose: () => void;
  onGenerateQuestions: (
    courseId: string,
    count?: number
  ) => Promise<Array<ExamQuestion & { sourceSessionId?: string; sourceSessionTitle?: string }>>;
  onRunQuestion: (courseId: string, question: ExamQuestion) => Promise<CourseExamItemResult>;
  onJumpToSession: (sessionId: string) => void;
}

type QuestionItem = ExamQuestion & { sourceSessionId?: string; sourceSessionTitle?: string };

export function CourseExamModal({
  open,
  course,
  sessions,
  onClose,
  onGenerateQuestions,
  onRunQuestion,
  onJumpToSession,
}: CourseExamModalProps) {
  const { t } = useI18n();
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [results, setResults] = useState<Record<string, CourseExamItemResult>>({});
  const [generating, setGenerating] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [runningAll, setRunningAll] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const composite = useMemo(
    () => buildCourseCompositeBrain(course, sessions),
    [course, sessions]
  );

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    setQuestions([]);
    setResults({});
    setErrorMsg(null);
  }, [course.id]);

  const gradedList = useMemo(
    () =>
      questions
        .map((q) => results[q.id])
        .filter((r): r is CourseExamItemResult => Boolean(r?.examRecord)),
    [questions, results]
  );

  const avgScore = useMemo(() => {
    if (gradedList.length === 0) return null;
    const sum = gradedList.reduce((acc, r) => acc + (r.examRecord?.diagnosis.score ?? 0), 0);
    return Math.round(sum / gradedList.length);
  }, [gradedList]);

  const weakTopics = useMemo(() => {
    const map = new Map<string, { sessionId: string; sessionTitle: string; hits: number }>();
    for (const r of gradedList) {
      if (r.examRecord?.diagnosis.isCorrect) continue;
      for (const w of r.weakSessions) {
        const prev = map.get(w.sessionId);
        if (prev) prev.hits += 1;
        else map.set(w.sessionId, { ...w, hits: 1 });
      }
      if (r.weakSessions.length === 0 && r.question.sourceSessionId && r.question.sourceSessionTitle) {
        const sid = r.question.sourceSessionId;
        const prev = map.get(sid);
        if (prev) prev.hits += 1;
        else map.set(sid, { sessionId: sid, sessionTitle: r.question.sourceSessionTitle, hits: 1 });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.hits - a.hits);
  }, [gradedList]);

  if (!open) return null;

  const canGenerate = composite.includedSessions.length > 0;

  const handleGenerate = async () => {
    if (!canGenerate || generating) return;
    setGenerating(true);
    setErrorMsg(null);
    setResults({});
    try {
      const generated = await onGenerateQuestions(course.id, 3);
      setQuestions(generated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setGenerating(false);
    }
  };

  const handleRunOne = async (q: QuestionItem) => {
    if (runningId || runningAll) return;
    setRunningId(q.id);
    setErrorMsg(null);
    try {
      const res = await onRunQuestion(course.id, q);
      setResults((prev) => ({ ...prev, [q.id]: res }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setRunningId(null);
    }
  };

  const handleRunAll = async () => {
    if (questions.length === 0 || runningAll || runningId) return;
    setRunningAll(true);
    setErrorMsg(null);
    try {
      for (const q of questions) {
        if (results[q.id]?.examRecord) continue;
        setRunningId(q.id);
        const res = await onRunQuestion(course.id, q);
        setResults((prev) => ({ ...prev, [q.id]: res }));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setRunningId(null);
      setRunningAll(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="animate-ea-fade-in fixed inset-0 z-50 flex items-center justify-center bg-[#1c1917]/35 p-3 sm:p-5 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-ea-modal flex h-[min(86vh,720px)] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[#e7e0d9] bg-[#faf6f2] shadow-2xl"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#e7e0d9] bg-white px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <GraduationCap className="h-4 w-4 shrink-0 text-amber-600" />
              <h3 className="truncate text-sm font-semibold text-[#1c1917]">
                {t.courseExamTitle}
              </h3>
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: course.accentColor }}
              />
              <span className="truncate text-xs text-[#6e6760]">{course.name}</span>
            </div>
            <p className="mt-0.5 text-[11px] text-[#78716c]">
              {t.courseExamSubtitle(
                composite.includedSessions.length,
                composite.brain.concepts.length,
                composite.brain.rules.length
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[#78716c] hover:bg-[#f3eeea] hover:text-[#1c1917] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Action Toolbar */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#e7e0d9] bg-[#f7f3ee] px-5 py-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!canGenerate || generating || runningAll}
              onClick={() => void handleGenerate()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1c1917] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#332e2b] disabled:opacity-45 cursor-pointer"
            >
              {generating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              {generating ? t.courseExamGenerating : t.courseExamGenerate}
            </button>
            {questions.length > 0 && (
              <button
                type="button"
                disabled={runningAll || Boolean(runningId)}
                onClick={() => void handleRunAll()}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e0d9] bg-white px-3.5 py-1.5 text-xs font-medium text-[#1c1917] hover:border-[#1c1917] disabled:opacity-45 cursor-pointer"
              >
                {runningAll ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3 w-3" />
                )}
                {t.courseExamRunAll}
              </button>
            )}
          </div>

          {avgScore !== null && (
            <span
              className={`rounded-full px-2.5 py-1 font-mono text-[11px] font-semibold ${
                avgScore >= 80
                  ? 'bg-emerald-100 text-emerald-900'
                  : avgScore >= 60
                    ? 'bg-amber-100 text-amber-900'
                    : 'bg-rose-100 text-rose-800'
              }`}
            >
              {t.courseExamAvgScore(avgScore)}
            </span>
          )}
        </div>

        {/* Weak Topics Attribution Bar */}
        {weakTopics.length > 0 && (
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-amber-200 bg-amber-50/70 px-5 py-2.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-900">
              <AlertTriangle className="h-3.5 w-3.5" />
              {t.courseExamWeakTopics}:
            </span>
            {weakTopics.map((wt) => (
              <button
                key={wt.sessionId}
                type="button"
                onClick={() => {
                  onJumpToSession(wt.sessionId);
                  onClose();
                }}
                className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-amber-900 hover:border-amber-500 cursor-pointer"
              >
                <span className="max-w-[160px] truncate">{wt.sessionTitle}</span>
                <span className="text-amber-700">{t.courseExamGoFix}</span>
              </button>
            ))}
          </div>
        )}

        {errorMsg && (
          <div className="shrink-0 border-b border-rose-200 bg-rose-50/70 px-5 py-2 text-xs text-rose-800">
            {errorMsg}
          </div>
        )}

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-5 space-y-3">
          {!canGenerate ? (
            <div className="rounded-2xl border border-dashed border-[#dfd8d0] bg-white/70 p-10 text-center text-xs text-[#78716c]">
              {t.courseExamEmpty}
            </div>
          ) : questions.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#dfd8d0] bg-white/70 p-10 text-center">
              <Brain className="h-7 w-7 text-amber-600/70" strokeWidth={1.6} />
              <p className="text-xs text-[#6e6760]">{t.courseExamGenerate}</p>
            </div>
          ) : (
            questions.map((q, idx) => {
              const res = results[q.id];
              const diag = res?.examRecord?.diagnosis;
              const isBusy = runningId === q.id;
              return (
                <div
                  key={q.id}
                  className="rounded-2xl border border-[#e7e0d9] bg-white p-4 copilot-card-shadow space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="shrink-0 rounded-full bg-[#f3eeea] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#1c1917]">
                        {t.examQuestionTab(idx + 1)}
                      </span>
                      {q.sourceSessionTitle && (
                        <span className="truncate text-[11px] text-[#78716c]">
                          {q.sourceSessionTitle}
                        </span>
                      )}
                    </div>

                    {diag ? (
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10.5px] font-semibold ${
                          diag.isCorrect
                            ? 'bg-emerald-100 text-emerald-900'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {diag.isCorrect ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <AlertTriangle className="h-3 w-3" />
                        )}
                        {diag.score}/100
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(runningId) || runningAll}
                        onClick={() => void handleRunOne(q)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#e7e0d9] bg-[#faf6f2] px-2.5 py-1 text-[11px] font-medium text-[#1c1917] hover:border-[#1c1917] disabled:opacity-45 cursor-pointer"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Play className="h-2.5 w-2.5" />
                        )}
                        {t.examRunBtn(composite.brain.apprenticeName)}
                      </button>
                    )}
                  </div>

                  <p className="text-[13.5px] leading-relaxed text-[#1c1917]">{q.prompt}</p>

                  {res?.examRecord && (
                    <div className="animate-ea-fade-in space-y-2 rounded-xl border border-[#efeae4] bg-[#faf6f2] p-3 text-xs">
                      <div className="text-[#292524]">
                        <span className="font-semibold">{t.examAnswerHeading(composite.brain.apprenticeName)}: </span>
                        {!res.examRecord.answer.canAnswer
                          ? res.examRecord.answer.missingKnowledge ||
                            t.examHonestAbstentionFallback
                          : res.examRecord.answer.finalAnswer}
                      </div>
                      <div className="border-t border-[#e7e0d9] pt-2 text-[#44403c]">
                        <span className="font-semibold">{t.examVerdictLabel}</span>
                        {res.examRecord.diagnosis.verdict}
                      </div>
                      {res.examRecord.diagnosis.misconceptionSummary && (
                        <div className="text-rose-800">
                          <span className="font-semibold">{t.examMisconceptionLabel}</span>
                          {res.examRecord.diagnosis.misconceptionSummary}
                        </div>
                      )}
                      {res.examRecord.diagnosis.suggestedTeachingHint && (
                        <div className="text-[#57534e]">
                          <span className="font-semibold">{t.examHintLabel}</span>
                          {res.examRecord.diagnosis.suggestedTeachingHint}
                        </div>
                      )}
                      {!res.examRecord.diagnosis.isCorrect &&
                        res.weakSessions.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            {res.weakSessions.map((ws) => (
                              <button
                                key={ws.sessionId}
                                type="button"
                                onClick={() => {
                                  onJumpToSession(ws.sessionId);
                                  onClose();
                                }}
                                className="inline-flex items-center gap-1 rounded-full border border-[#e7e0d9] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#1c1917] hover:border-[#1c1917] cursor-pointer"
                              >
                                <span>{ws.sessionTitle}</span>
                                <ArrowUpRight className="h-3 w-3" />
                              </button>
                            ))}
                          </div>
                        )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
