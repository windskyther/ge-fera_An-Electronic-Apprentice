import type { Course, ReviewCard, ReviewSourceType } from './types.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export type ReviewQuality = 1 | 3 | 4 | 5;

export function createReviewCard(params: {
  courseId: string;
  sourceType: ReviewSourceType;
  sourceId: string;
  frontPrompt: string;
  backReference: string;
  sourceLocation?: string;
  dueNow?: boolean;
  now?: number;
}): ReviewCard {
  const now = params.now ?? Date.now();
  return {
    id: `rev_${now}_${Math.random().toString(36).slice(2, 6)}`,
    courseId: params.courseId,
    sourceType: params.sourceType,
    sourceId: params.sourceId,
    frontPrompt: params.frontPrompt.trim(),
    backReference: params.backReference.trim(),
    sourceLocation: params.sourceLocation,
    nextReviewAt: params.dueNow ? now : now + DAY_MS,
    intervalDays: params.dueNow ? 0 : 1,
    easeFactor: 2.5,
    repetitions: 0,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Lightweight SM-2 spaced-repetition scheduler.
 * quality: 1 = forgot / needs re-teach, 3 = hard, 4 = good, 5 = mastered easily.
 */
export function scheduleNextReview(
  card: ReviewCard,
  quality: ReviewQuality,
  now = Date.now()
): ReviewCard {
  let repetitions = card.repetitions;
  let intervalDays = card.intervalDays;
  let easeFactor = card.easeFactor;

  if (quality < 3) {
    repetitions = 0;
    intervalDays = 1;
  } else {
    if (repetitions === 0) {
      intervalDays = 1;
    } else if (repetitions === 1) {
      intervalDays = 3;
    } else {
      intervalDays = Math.max(1, Math.round(intervalDays * easeFactor));
    }
    repetitions += 1;
  }

  easeFactor = Math.max(
    1.3,
    Number((easeFactor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))).toFixed(2))
  );

  return {
    ...card,
    repetitions,
    intervalDays,
    easeFactor,
    nextReviewAt: now + intervalDays * DAY_MS,
    updatedAt: now,
  };
}

export function isCardDue(card: ReviewCard, now = Date.now()): boolean {
  return card.nextReviewAt <= now;
}

function escapeCsvCell(value: string): string {
  const normalized = value.replace(/\r\n?/g, '\n').replace(/\n/g, '<br>');
  if (/[",\n]/.test(normalized)) {
    return `"${normalized.replace(/"/g, '""')}"`;
  }
  return normalized;
}

/**
 * Exports review cards into a UTF-8 BOM RFC-4180 CSV file compatible with Anki import.
 * Columns: Front, Back, Tags
 */
export function exportReviewCardsToAnkiCsv(
  cards: ReviewCard[],
  courses: Pick<Course, 'id' | 'name'>[]
): string {
  const courseMap = new Map(courses.map((c) => [c.id, c.name]));
  const rows: string[] = ['Front,Back,Tags'];
  for (const card of cards) {
    const courseName = courseMap.get(card.courseId) ?? '';
    const cleanTag = courseName.trim().replace(/\s+/g, '_');
    const tags = cleanTag ? `ge-fera ${cleanTag}` : 'ge-fera';
    rows.push(
      [
        escapeCsvCell(card.frontPrompt.trim()),
        escapeCsvCell(card.backReference.trim()),
        escapeCsvCell(tags),
      ].join(',')
    );
  }
  return `\uFEFF${rows.join('\r\n')}\r\n`;
}
