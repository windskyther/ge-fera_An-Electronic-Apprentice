import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  FileText,
  ListChecks,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  ScanText,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import type { ApprenticeBrain, ExamQuestion } from '@core/index.js';
import { useI18n } from '../../i18n/index.js';
import type { ExamRecord } from '../../store/db.js';
import { RichStudyText } from '../RichText/RichStudyText.js';

interface ExamPanelProps {
  apprenticeName: string;
  brain: ApprenticeBrain;
  questions: ExamQuestion[];
  selectedQuestionId: string | null;
  examHistory: ExamRecord[];
  isExamining: boolean;
  isGeneratingQuestions?: boolean;
  hasBrainKnowledge?: boolean;
  onSelectQuestion: (id: string) => void;
  onRunExam: (question: ExamQuestion) => void;
  onRunAllUnpassed?: () => void;
  onGenerateFromBrain?: () => void;
  onAddCustomQuestion: (question: ExamQuestion) => void;
  onUpdateQuestion?: (questionId: string, patch: { prompt: string; referenceAnswer: string }) => void;
  onDeleteQuestion?: (questionId: string) => void;
  onTraceMessage: (msgId: string) => void;
  onHighlightNode: (nodeId: string) => void;
  onBackToTeach: () => void;
  linkedDocumentId?: string;
  onOpenLinkedDocument?: (docId: string, location?: string | null) => void;
  linkedCaptureId?: string;
  onOpenLinkedCapture?: (captureId: string) => void;
}

export function ExamPanel({
  apprenticeName,
  brain,
  questions,
  selectedQuestionId,
  examHistory,
  isExamining,
  isGeneratingQuestions = false,
  hasBrainKnowledge = false,
  onSelectQuestion,
  onRunExam,
  onRunAllUnpassed,
  onGenerateFromBrain,
  onAddCustomQuestion,
  onUpdateQuestion,
  onDeleteQuestion,
  onTraceMessage,
  onHighlightNode,
  onBackToTeach,
  linkedDocumentId,
  onOpenLinkedDocument,
  linkedCaptureId,
  onOpenLinkedCapture,
}: ExamPanelProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [customPrompt, setCustomPrompt] = useState('');
  const [customAnswer, setCustomAnswer] = useState('');
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [editPrompt, setEditPrompt] = useState('');
  const [editAnswer, setEditAnswer] = useState('');
  const { lang, t } = useI18n();

  const selectedQuestion =
    questions.find((q) => q.id === selectedQuestionId) ?? questions[0] ?? null;

  useEffect(() => {
    setEditingQuestionId(null);
  }, [selectedQuestion?.id]);

  const conceptById = new Map(brain.concepts.map((c) => [c.id, c]));
  const ruleById = new Map(brain.rules.map((r) => [r.id, r]));

  const formatRuleTag = (rid: string) => {
    const rule = ruleById.get(rid);
    if (!rule) return t.examRuleFallback;
    const relatedLabel = rule.relatedConceptIds
      .map((cid) => conceptById.get(cid)?.label)
      .find(Boolean);
    const snippet =
      rule.statement.length > 14 ? `${rule.statement.slice(0, 14)}…` : rule.statement;
    return relatedLabel ? `${relatedLabel} · ${snippet}` : snippet;
  };

  const formatConceptTag = (cid: string) => {
    return conceptById.get(cid)?.label ?? t.examConceptFallback;
  };

  const recordsForQuestion = selectedQuestion
    ? examHistory.filter((r) => r.question.id === selectedQuestion.id)
    : [];
  const latestRecordForQuestion =
    recordsForQuestion[recordsForQuestion.length - 1] ??
    (!selectedQuestion ? examHistory[examHistory.length - 1] ?? null : null);
  const previousRecordForQuestion =
    recordsForQuestion.length >= 2 ? recordsForQuestion[recordsForQuestion.length - 2] : null;
  const scoreDelta =
    previousRecordForQuestion && latestRecordForQuestion
      ? latestRecordForQuestion.diagnosis.score - previousRecordForQuestion.diagnosis.score
      : null;
  const unpassedCount = questions.filter(
    (q) => !examHistory.some((r) => r.question.id === q.id && r.diagnosis.isCorrect)
  ).length;

  const handleAddQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customPrompt.trim() || !customAnswer.trim()) return;
    onAddCustomQuestion({
      id: `user_q_${Date.now()}`,
      prompt: customPrompt.trim(),
      referenceAnswer: customAnswer.trim(),
      keyPoints: [],
      targetMisconception: lang === 'en' ? 'Custom Question' : '自定义考题',
    });
    setCustomPrompt('');
    setCustomAnswer('');
    setShowAddForm(false);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-6">
      <div className="mx-auto w-full max-w-[740px] space-y-6">
        {/* Question selector strip */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {questions.map((q, idx) => {
              const active = selectedQuestion?.id === q.id;
              const passed = examHistory.some(
                (r) => r.question.id === q.id && r.diagnosis.isCorrect
              );
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => onSelectQuestion(q.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all duration-200 active:scale-[0.97] cursor-pointer ${
                    active
                      ? 'bg-[#1c1917] text-white'
                      : 'border border-[#e7e0d9] bg-white text-[#44403c] hover:border-[#cfc6bd]'
                  }`}
                >
                  {t.examQuestionTab(idx + 1)}
                  {passed && (
                    <Check
                      className={`h-3.5 w-3.5 ${active ? 'text-emerald-300' : 'text-emerald-600'}`}
                    />
                  )}
                </button>
              );
            })}

            {onGenerateFromBrain && (
              <button
                type="button"
                disabled={!hasBrainKnowledge || isGeneratingQuestions || isExamining}
                onClick={onGenerateFromBrain}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e0d9] bg-white px-3 py-1.5 text-xs font-medium text-[#1c1917] copilot-card-shadow transition-all duration-200 hover:border-[#1c1917] active:scale-[0.97] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                {isGeneratingQuestions ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {isGeneratingQuestions ? t.examGeneratingBtn : t.examGenerateBtn}
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center gap-1 rounded-full border border-dashed border-[#d6cec6] px-3 py-1.5 text-xs font-medium text-[#6e6760] transition-colors duration-200 hover:border-[#1c1917] hover:text-[#1c1917] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              {t.examCustomBtn}
            </button>
          </div>
        </div>

        {/* Inline add question form */}
        {showAddForm && (
          <form
            onSubmit={handleAddQuestion}
            className="animate-ea-fade-up rounded-2xl border border-[#e7e0d9] bg-white p-4 copilot-card-shadow space-y-3"
          >
            <input
              type="text"
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              placeholder={t.examCustomPromptPlaceholder}
              className="w-full rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3.5 py-2 text-xs text-[#1c1917] transition-colors focus:border-[#1c1917] focus:bg-white focus:outline-none"
            />
            <input
              type="text"
              value={customAnswer}
              onChange={(e) => setCustomAnswer(e.target.value)}
              placeholder={t.examCustomAnswerPlaceholder}
              className="w-full rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3.5 py-2 text-xs text-[#1c1917] transition-colors focus:border-[#1c1917] focus:bg-white focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="rounded-lg px-3 py-1.5 text-xs text-[#6e6760] transition-colors hover:bg-[#f3eeea] cursor-pointer"
              >
                {t.examCancel}
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#1c1917] px-3.5 py-1.5 text-xs font-medium text-white transition-all hover:bg-[#332e2b] active:scale-95 cursor-pointer"
              >
                {t.examAddToBank}
              </button>
            </div>
          </form>
        )}

        {/* Empty Question Bank State (typical for fresh Free-Talk sessions) */}
        {!selectedQuestion && (
          <div className="animate-ea-fade-up rounded-2xl border border-[#e7e0d9] bg-white px-6 py-10 text-center copilot-card-shadow">
            <p className="text-sm font-medium text-[#1c1917]">
              {hasBrainKnowledge ? t.examEmptyHasBrain : t.examEmptyNoBrain}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {hasBrainKnowledge && onGenerateFromBrain ? (
                <button
                  type="button"
                  disabled={isGeneratingQuestions}
                  onClick={onGenerateFromBrain}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#1c1917] px-5 py-2 text-xs font-medium text-white transition-all duration-200 hover:bg-[#332e2b] active:scale-[0.97] disabled:opacity-50 cursor-pointer"
                >
                  {isGeneratingQuestions ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  {isGeneratingQuestions ? t.examGeneratingLong : t.examGenerateBtn}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onBackToTeach}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#1c1917] px-5 py-2 text-xs font-medium text-white transition-all duration-200 hover:bg-[#332e2b] active:scale-[0.97] cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  {t.examBackToChat}
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowAddForm(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e0d9] bg-white px-4 py-2 text-xs font-medium text-[#44403c] transition-colors hover:border-[#1c1917] hover:text-[#1c1917] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.examCustomBtn}
              </button>
            </div>
          </div>
        )}

        {/* Selected Question Block */}
        {selectedQuestion && (
          <div
            key={selectedQuestion.id}
            className="animate-ea-fade-up rounded-2xl border border-[#e7e0d9] bg-white p-5 copilot-card-shadow"
          >
            {editingQuestionId === selectedQuestion.id ? (
              <div className="space-y-3">
                <textarea
                  rows={2}
                  value={editPrompt}
                  onChange={(e) => setEditPrompt(e.target.value)}
                  placeholder={t.examCustomPromptPlaceholder}
                  className="w-full resize-none rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3.5 py-2 text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                />
                <input
                  type="text"
                  value={editAnswer}
                  onChange={(e) => setEditAnswer(e.target.value)}
                  placeholder={t.examCustomAnswerPlaceholder}
                  className="w-full rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3.5 py-2 text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingQuestionId(null)}
                    className="rounded-lg px-3 py-1.5 text-xs text-[#6e6760] hover:bg-[#f3eeea] cursor-pointer"
                  >
                    {t.examCancel}
                  </button>
                  <button
                    type="button"
                    disabled={!editPrompt.trim()}
                    onClick={() => {
                      onUpdateQuestion?.(selectedQuestion.id, {
                        prompt: editPrompt.trim(),
                        referenceAnswer: editAnswer.trim(),
                      });
                      setEditingQuestionId(null);
                    }}
                    className="rounded-lg bg-[#1c1917] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#332e2b] disabled:opacity-45 cursor-pointer"
                  >
                    {t.brainEditSave}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 text-[16px] font-semibold leading-relaxed text-[#1c1917]">
                    <RichStudyText content={selectedQuestion.prompt} compact />
                  </div>
                  {(onUpdateQuestion || onDeleteQuestion) && (
                    <div className="flex shrink-0 items-center gap-0.5">
                      {onUpdateQuestion && (
                        <button
                          type="button"
                          disabled={isExamining}
                          onClick={() => {
                            setEditingQuestionId(selectedQuestion.id);
                            setEditPrompt(selectedQuestion.prompt);
                            setEditAnswer(selectedQuestion.referenceAnswer);
                          }}
                          title={t.examEditQuestion}
                          className="rounded-lg p-1.5 text-[#9b938b] hover:bg-[#f3eeea] hover:text-[#1c1917] disabled:opacity-40 cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {onDeleteQuestion && (
                        <button
                          type="button"
                          disabled={isExamining}
                          onClick={() => onDeleteQuestion(selectedQuestion.id)}
                          title={t.examDeleteQuestion}
                          className="rounded-lg p-1.5 text-[#9b938b] hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
                {(selectedQuestion.targetMisconception || selectedQuestion.sourceCitation) && (
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#78716c]">
                    {selectedQuestion.sourceCitation && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#f3eeea] px-2 py-0.5 text-[11px] font-medium text-[#44403c]">
                        <FileText className="h-3 w-3 text-[#78716c]" />
                        {selectedQuestion.sourceCitation}
                      </span>
                    )}
                    {selectedQuestion.targetMisconception && (
                      <span>{t.examTargetMisconception(selectedQuestion.targetMisconception)}</span>
                    )}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-[#f0eae4] pt-3.5">
                  {unpassedCount >= 2 && onRunAllUnpassed && (
                    <button
                      type="button"
                      disabled={isExamining}
                      onClick={onRunAllUnpassed}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e0d9] bg-white px-3.5 py-2 text-xs font-medium text-[#1c1917] transition-all hover:border-[#1c1917] disabled:opacity-50 cursor-pointer"
                    >
                      <ListChecks className="h-3.5 w-3.5" />
                      {t.examRunAllBtn(unpassedCount)}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isExamining}
                    onClick={() => onRunExam(selectedQuestion)}
                    className="inline-flex items-center gap-2 rounded-full bg-[#1c1917] px-4 py-2 text-xs font-medium text-white transition-all duration-200 hover:bg-[#332e2b] active:scale-[0.97] disabled:opacity-50 cursor-pointer"
                  >
                    {isExamining ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        {t.examRunningBtn}
                      </>
                    ) : (
                      <>
                        <RefreshCw className="h-3.5 w-3.5" />
                        {t.examRunBtn(apprenticeName)}
                      </>
                    )}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Editorial Exam Report with staggered reveal */}
        {latestRecordForQuestion && (
          <div key={latestRecordForQuestion.id} className="space-y-6 pt-1">
            <section className="animate-ea-fade-up space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-[#1c1917]">
                  {t.examAnswerHeading(apprenticeName)}
                </h3>
                <div className="flex items-center gap-2 font-mono text-[11px] text-[#6e6760]">
                  <span>
                    Grounded CoT{' '}
                    {Math.round(latestRecordForQuestion.groundedness.groundednessScore * 100)}%
                  </span>
                  {latestRecordForQuestion.retriesUsed > 0 && (
                    <>
                      <span>·</span>
                      <span>{t.examRetries(latestRecordForQuestion.retriesUsed)}</span>
                    </>
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-[#e7e0d9] bg-white px-4 py-3.5 text-[15px] leading-relaxed text-[#1c1917] copilot-card-shadow">
                <RichStudyText content={latestRecordForQuestion.answer.finalAnswer} compact />
              </div>

              {latestRecordForQuestion.answer.thoughtSteps.length > 0 ? (
                <ul className="list-disc space-y-2.5 pl-4 text-sm leading-relaxed text-[#44403c] marker:text-[#a8a29e]">
                  {latestRecordForQuestion.answer.thoughtSteps.map((step, i) => (
                    <li key={i}>
                      <span>{step.step}</span>
                      <span className="ml-2 inline-flex flex-wrap gap-1 align-middle">
                        {step.usedRuleIds.map((rid) => {
                          const rule = ruleById.get(rid);
                          return (
                            <button
                              key={rid}
                              type="button"
                              title={rule ? t.examLocateRuleTitle(rule.statement) : t.examRuleFallback}
                              onClick={() => onHighlightNode(rid)}
                              className="max-w-[220px] truncate rounded-md border border-[#e7e0d9] bg-white px-2 py-0.5 text-[11px] font-medium text-[#1c1917] transition-all duration-200 hover:border-[#1c1917] hover:bg-[#1c1917] hover:text-white active:scale-95 cursor-pointer"
                            >
                              {formatRuleTag(rid)}
                            </button>
                          );
                        })}
                        {step.usedConceptIds.map((cid) => {
                          const concept = conceptById.get(cid);
                          return (
                            <button
                              key={cid}
                              type="button"
                              title={
                                concept
                                  ? t.examLocateConceptTitle(concept.label)
                                  : t.examConceptFallback
                              }
                              onClick={() => onHighlightNode(cid)}
                              className="max-w-[160px] truncate rounded-md border border-[#e7e0d9] bg-[#f5f0eb] px-2 py-0.5 text-[11px] font-medium text-[#57534e] transition-all duration-200 hover:border-[#1c1917] hover:text-[#1c1917] active:scale-95 cursor-pointer"
                            >
                              {formatConceptTag(cid)}
                            </button>
                          );
                        })}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                !latestRecordForQuestion.answer.canAnswer && (
                  <p className="text-xs leading-relaxed text-[#6e6760]">
                    <strong>{t.examHonestAbstentionTitle}</strong>
                    {latestRecordForQuestion.answer.missingKnowledge ||
                      t.examHonestAbstentionFallback}
                  </p>
                )
              )}
            </section>

            <hr className="border-[#e7dfd8]" />

            <section
              className="animate-ea-fade-up space-y-3.5"
              style={{ animationDelay: '90ms' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${
                      latestRecordForQuestion.diagnosis.isCorrect
                        ? 'bg-emerald-600'
                        : 'bg-rose-600'
                    }`}
                  />
                  <h3 className="text-base font-bold text-[#1c1917]">
                    {t.examDiagnosisHeading}
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  {previousRecordForQuestion && scoreDelta !== null && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${
                        scoreDelta > 0
                          ? 'bg-emerald-50 text-emerald-700'
                          : scoreDelta < 0
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-[#f3eeea] text-[#6e6760]'
                      }`}
                    >
                      <TrendingUp className="h-3 w-3" />
                      {t.examGrowthLabel(
                        previousRecordForQuestion.diagnosis.score,
                        latestRecordForQuestion.diagnosis.score
                      )}
                      {scoreDelta !== 0 && ` (${scoreDelta > 0 ? '+' : ''}${scoreDelta})`}
                    </span>
                  )}
                  <span className="font-mono text-sm font-bold text-[#1c1917]">
                    {latestRecordForQuestion.diagnosis.score} / 100
                  </span>
                </div>
              </div>

              {previousRecordForQuestion &&
                !previousRecordForQuestion.diagnosis.isCorrect &&
                latestRecordForQuestion.diagnosis.isCorrect &&
                previousRecordForQuestion.diagnosis.misconceptionSummary && (
                  <div className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800">
                    <Check className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {t.examFixedMisconception(
                        previousRecordForQuestion.diagnosis.misconceptionSummary
                      )}
                    </span>
                  </div>
                )}

              <ul className="list-disc space-y-2 pl-4 text-[14.5px] leading-relaxed text-[#292524] marker:text-[#a8a29e]">
                <li>
                  <strong>{t.examVerdictLabel}</strong>
                  {latestRecordForQuestion.diagnosis.verdict}
                </li>
                {latestRecordForQuestion.diagnosis.misconceptionSummary && (
                  <li>
                    <strong>{t.examMisconceptionLabel}</strong>
                    {latestRecordForQuestion.diagnosis.misconceptionSummary}
                  </li>
                )}
                <li>
                  <strong>{t.examHintLabel}</strong>
                  {latestRecordForQuestion.diagnosis.suggestedTeachingHint}
                </li>
                {latestRecordForQuestion.diagnosis.documentReference && (
                  <li>
                    <strong>{t.examDocRefLabel}</strong>
                    {latestRecordForQuestion.diagnosis.documentReference}
                  </li>
                )}
              </ul>

              <div className="pt-2">
                <div className="flex flex-wrap gap-2.5">
                  {!latestRecordForQuestion.diagnosis.isCorrect &&
                    latestRecordForQuestion.tracedOrigins.sourceMessages.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onTraceMessage(m.id)}
                        className="group flex min-w-[210px] max-w-[290px] flex-1 flex-col justify-between rounded-2xl border border-[#e7e0d9] bg-white p-3.5 text-left copilot-card-shadow transition-all duration-200 hover:-translate-y-0.5 hover:border-[#1c1917] active:scale-[0.985] cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#6e6760]">
                            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-rose-600 font-mono text-[9px] font-bold text-white">
                              !
                            </span>
                            {t.examSourceQuoteTag}
                          </span>
                          <ArrowUpRight className="h-3.5 w-3.5 text-[#9b938b] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#1c1917]" />
                        </div>
                        <p className="mt-2 line-clamp-2 text-xs font-semibold leading-snug text-[#1c1917]">
                          “{m.content}”
                        </p>
                      </button>
                    ))}

                  {linkedDocumentId && onOpenLinkedDocument && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenLinkedDocument(
                          linkedDocumentId,
                          latestRecordForQuestion.diagnosis.documentReference ?? null
                        )
                      }
                      className="group flex min-w-[160px] flex-col items-start justify-between rounded-2xl border border-[#e7e0d9] bg-white p-3.5 text-left copilot-card-shadow transition-all duration-200 hover:-translate-y-0.5 hover:border-[#1c1917] active:scale-[0.985] cursor-pointer"
                    >
                      <FileText className="h-4 w-4 text-amber-700" />
                      <span className="mt-2 text-xs font-semibold text-[#1c1917]">
                        {t.examViewSourceBtn}
                      </span>
                    </button>
                  )}

                  {linkedCaptureId && onOpenLinkedCapture && (
                    <button
                      type="button"
                      onClick={() => onOpenLinkedCapture(linkedCaptureId)}
                      className="group flex min-w-[160px] flex-col items-start justify-between rounded-2xl border border-[#e7e0d9] bg-white p-3.5 text-left copilot-card-shadow transition-all duration-200 hover:-translate-y-0.5 hover:border-[#1c1917] active:scale-[0.985] cursor-pointer"
                    >
                      <ScanText className="h-4 w-4 text-amber-700" />
                      <span className="mt-2 text-xs font-semibold text-[#1c1917]">
                        {t.examViewCaptureBtn}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onBackToTeach}
                    className="group flex min-w-[120px] flex-col items-start justify-between rounded-2xl border border-[#e7e0d9] bg-white p-3.5 text-left copilot-card-shadow transition-all duration-200 hover:-translate-y-0.5 hover:border-[#1c1917] active:scale-[0.985] cursor-pointer"
                  >
                    <ArrowLeft className="h-4 w-4 text-[#44403c] transition-transform duration-200 group-hover:-translate-x-0.5" />
                    <span className="mt-2 text-xs font-semibold text-[#1c1917]">
                      {latestRecordForQuestion.diagnosis.isCorrect
                        ? t.examBackContinue
                        : t.examBackFix}
                    </span>
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
