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

export interface ParsedCsvReviewCard {
  frontPrompt: string;
  backReference: string;
  courseHint?: string;
}

function parseDelimitedRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function normalizeCsvCell(raw: string): string {
  return raw.replace(/<br\s*\/?>/gi, '\n').trim();
}

/**
 * Parses review cards from an RFC-4180 CSV or Anki TSV/text export.
 * Expects at least two columns (Front, Back) and optionally a 3rd Tags column.
 */
export function parseReviewCardsFromCsv(raw: string): ParsedCsvReviewCard[] {
  const cleaned = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = cleaned.split('\n');
  let delimiter: string | null = null;
  let bodyStart = 0;

  while (bodyStart < lines.length) {
    const trimmed = lines[bodyStart].trim();
    if (!trimmed) {
      bodyStart += 1;
      continue;
    }
    if (/^#(separator|html|columns|notetype|deck|tags column|guid column)\s*:/i.test(trimmed)) {
      const sepMatch = /^#separator\s*:\s*(.+)$/i.exec(trimmed);
      if (sepMatch) {
        const sepVal = sepMatch[1].trim().toLowerCase();
        if (sepVal === 'tab' || sepVal === '\\t') delimiter = '\t';
        else if (sepVal === 'comma') delimiter = ',';
        else if (sepVal === 'semicolon') delimiter = ';';
      }
      bodyStart += 1;
      continue;
    }
    break;
  }

  const body = lines.slice(bodyStart).join('\n');
  if (!body.trim()) return [];

  if (!delimiter) {
    const firstLine = lines[bodyStart] ?? '';
    let hasUnquotedComma = false;
    let hasUnquotedTab = false;
    let inQ = false;
    for (let i = 0; i < firstLine.length; i += 1) {
      const c = firstLine[i];
      if (c === '"') inQ = !inQ;
      else if (!inQ && c === ',') hasUnquotedComma = true;
      else if (!inQ && c === '\t') hasUnquotedTab = true;
    }
    delimiter = hasUnquotedTab && !hasUnquotedComma ? '\t' : ',';
  }

  const rows = parseDelimitedRows(body, delimiter);
  const out: ParsedCsvReviewCard[] = [];

  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    if (r.length < 2) continue;
    const front = normalizeCsvCell(r[0] ?? '');
    const back = normalizeCsvCell(r[1] ?? '');
    if (!front || !back) continue;

    if (
      i === 0 &&
      /^(front|question|正面|问题|题目)$/i.test(front) &&
      /^(back|answer|reference|背面|答案|解析)$/i.test(back)
    ) {
      continue;
    }

    const rawTags = normalizeCsvCell(r[2] ?? '');
    let courseHint: string | undefined;
    if (rawTags) {
      const candidate = rawTags
        .split(/\s+/)
        .map((s) => s.trim())
        .find((s) => s.length > 0 && s.toLowerCase() !== 'ge-fera');
      if (candidate) {
        courseHint = candidate.replace(/_/g, ' ');
      }
    }

    out.push({ frontPrompt: front, backReference: back, courseHint });
  }

  return out;
}
