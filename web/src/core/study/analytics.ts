import type { ApprenticeBrain } from '../brain/schema.js';
import type { ReferenceDocument } from '../documents/chunker.js';
import { isCardDue } from './review.js';
import type { Course, ReviewCard, StudyAnnotation, StudyCapture } from './types.js';

export interface AnalyticsSessionInput {
  id: string;
  courseId?: string;
  title: string;
  brain: ApprenticeBrain;
  examHistory: Array<{
    id: string;
    question: { id: string; prompt: string };
    diagnosis: {
      isCorrect: boolean;
      score: number;
      misconceptionSummary: string | null;
    };
    timestamp: number;
  }>;
  createdAt: number;
  updatedAt: number;
}

export interface AnalyticsConversationInput {
  id: string;
  messages: Array<{ role: 'user' | 'assistant'; timestamp: number }>;
}

export interface HeatmapDayCell {
  dateKey: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface CourseMasteryBar {
  courseId: string;
  courseName: string;
  accentColor: string;
  avgMastery: number;
  sessionCount: number;
  docCount: number;
  cardCount: number;
}

export interface ExamBreakthroughItem {
  id: string;
  sessionId: string;
  sessionTitle: string;
  questionPrompt: string;
  prevScore: number;
  nextScore: number;
  fixedSummary: string;
  timestamp: number;
}

export interface StudyAnalyticsSummary {
  heatmapDays: HeatmapDayCell[];
  currentStreakDays: number;
  activeDaysTotal: number;
  totalInteractions: number;
  totalConcepts: number;
  totalRules: number;
  solidConcepts: number;
  fixedMisconceptionsCount: number;
  dueReviewCount: number;
  masteredCardsCount: number;
  courseMastery: CourseMasteryBar[];
  recentBreakthroughs: ExamBreakthroughItem[];
}

const DAY_MS = 86_400_000;

export function toLocalDateKey(timestamp: number): string {
  const d = new Date(timestamp);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function scoreLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (count <= 2) return 1;
  if (count <= 5) return 2;
  if (count <= 9) return 3;
  return 4;
}

/**
 * Computes pure local-first learning insights (12-week heatmap, streaks, course mastery,
 * and fixed exam misconceptions) directly from IndexedDB entities.
 */
export function computeStudyAnalytics(
  input: {
    courses: Course[];
    documents: ReferenceDocument[];
    annotations: StudyAnnotation[];
    captures: StudyCapture[];
    sessions: AnalyticsSessionInput[];
    reviewCards: ReviewCard[];
    conversations: AnalyticsConversationInput[];
  },
  now = Date.now()
): StudyAnalyticsSummary {
  const dailyCounts = new Map<string, number>();
  const bump = (ts: number | undefined, weight = 1) => {
    if (!ts || !Number.isFinite(ts) || ts <= 0) return;
    const key = toLocalDateKey(ts);
    dailyCounts.set(key, (dailyCounts.get(key) ?? 0) + weight);
  };

  for (const ann of input.annotations) {
    bump(ann.createdAt, 1);
  }
  for (const cap of input.captures) {
    bump(cap.createdAt, 1);
  }
  for (const card of input.reviewCards) {
    bump(card.createdAt, 1);
    if (card.repetitions > 0 && card.updatedAt > card.createdAt) {
      bump(card.updatedAt, 1);
    }
  }
  for (const conv of input.conversations) {
    for (const msg of conv.messages) {
      if (msg.role === 'user') bump(msg.timestamp, 1);
    }
  }

  let totalConcepts = 0;
  let totalRules = 0;
  let solidConcepts = 0;
  let fixedMisconceptionsCount = 0;
  const breakthroughs: ExamBreakthroughItem[] = [];

  for (const sess of input.sessions) {
    totalConcepts += sess.brain.concepts.length;
    totalRules += sess.brain.rules.length;
    solidConcepts += sess.brain.concepts.filter((c) => c.status === 'solid').length;

    for (const msg of sess.brain.messages) {
      if (msg.role === 'student') bump(msg.timestamp, 1);
    }

    const byQuestion = new Map<string, AnalyticsSessionInput['examHistory']>();
    for (const rec of sess.examHistory) {
      bump(rec.timestamp, 2);
      const list = byQuestion.get(rec.question.id) ?? [];
      list.push(rec);
      byQuestion.set(rec.question.id, list);
    }

    for (const records of byQuestion.values()) {
      if (records.length < 2) continue;
      const sorted = [...records].sort((a, b) => a.timestamp - b.timestamp);
      const earliestFail = sorted.find((r) => !r.diagnosis.isCorrect);
      const latest = sorted[sorted.length - 1];
      if (
        earliestFail &&
        latest.timestamp > earliestFail.timestamp &&
        (latest.diagnosis.isCorrect || latest.diagnosis.score > earliestFail.diagnosis.score)
      ) {
        fixedMisconceptionsCount += 1;
        breakthroughs.push({
          id: `${sess.id}_${latest.id}`,
          sessionId: sess.id,
          sessionTitle: sess.title,
          questionPrompt: latest.question.prompt,
          prevScore: earliestFail.diagnosis.score,
          nextScore: latest.diagnosis.score,
          fixedSummary: earliestFail.diagnosis.misconceptionSummary || '',
          timestamp: latest.timestamp,
        });
      }
    }
  }

  const todayMidnight = new Date(now);
  todayMidnight.setHours(0, 0, 0, 0);
  const todayMs = todayMidnight.getTime();

  const totalDays = 84; // 12 weeks
  const heatmapDays: HeatmapDayCell[] = [];
  for (let i = totalDays - 1; i >= 0; i -= 1) {
    const key = toLocalDateKey(todayMs - i * DAY_MS);
    const count = dailyCounts.get(key) ?? 0;
    heatmapDays.push({ dateKey: key, count, level: scoreLevel(count) });
  }

  // Current streak (allows today to be 0 if yesterday was active)
  let currentStreakDays = 0;
  let offset = (dailyCounts.get(toLocalDateKey(todayMs)) ?? 0) > 0 ? 0 : 1;
  while (offset < 365) {
    const key = toLocalDateKey(todayMs - offset * DAY_MS);
    if ((dailyCounts.get(key) ?? 0) > 0) {
      currentStreakDays += 1;
      offset += 1;
    } else {
      break;
    }
  }

  const activeDaysTotal = Array.from(dailyCounts.values()).filter((c) => c > 0).length;
  const totalInteractions = Array.from(dailyCounts.values()).reduce((sum, c) => sum + c, 0);
  const dueReviewCount = input.reviewCards.filter((c) => isCardDue(c, now)).length;
  const masteredCardsCount = input.reviewCards.filter(
    (c) => c.repetitions >= 2 && c.intervalDays >= 6
  ).length;

  const courseMastery: CourseMasteryBar[] = input.courses
    .map((course) => {
      const cSessions = input.sessions.filter((s) => s.courseId === course.id);
      const docCount = input.documents.filter(
        (d) => d.courseId === course.id && d.sessionId === ''
      ).length;
      const cardCount = input.reviewCards.filter((c) => c.courseId === course.id).length;
      const avgMastery =
        cSessions.length > 0
          ? Math.round(
              cSessions.reduce((sum, s) => sum + s.brain.masteryScore, 0) / cSessions.length
            )
          : 0;
      return {
        courseId: course.id,
        courseName: course.name,
        accentColor: course.accentColor,
        avgMastery,
        sessionCount: cSessions.length,
        docCount,
        cardCount,
      };
    })
    .sort((a, b) => b.avgMastery - a.avgMastery || b.sessionCount - a.sessionCount);

  return {
    heatmapDays,
    currentStreakDays,
    activeDaysTotal,
    totalInteractions,
    totalConcepts,
    totalRules,
    solidConcepts,
    fixedMisconceptionsCount,
    dueReviewCount,
    masteredCardsCount,
    courseMastery,
    recentBreakthroughs: breakthroughs.sort((a, b) => b.timestamp - a.timestamp).slice(0, 6),
  };
}
