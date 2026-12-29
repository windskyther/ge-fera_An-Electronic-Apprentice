import { strFromU8, unzipSync } from 'fflate';
import type { ApprenticeBrain } from '../brain/schema.js';

export type DocumentFileType = 'pdf' | 'docx' | 'pptx' | 'text';

export interface DocumentChunk {
  id: string;
  documentId: string;
  index: number;
  location: string;
  text: string;
}

export interface DocumentKeyPoint {
  id: string;
  title: string;
  summary: string;
  location: string;
}

export interface ReferenceDocument {
  id: string;
  sessionId: string;
  courseId?: string;
  fileName: string;
  fileType: DocumentFileType;
  pageCount?: number;
  totalChars: number;
  scannedPagesWarning?: string;
  chunks: DocumentChunk[];
  outline?: DocumentKeyPoint[];
  sourceMarkdown?: string;
  pageTexts?: Array<{ page: number; text: string }>;
  createdAt: number;
}

export type CoverageStatus = 'covered' | 'partial' | 'flawed' | 'uncovered';

export interface DocumentCoverageItem {
  id: string;
  documentId: string;
  fileName: string;
  title: string;
  summary: string;
  location: string;
  status: CoverageStatus;
  matchedNodeId?: string;
  matchedLabel?: string;
}

export interface DocumentCoverageSummary {
  items: DocumentCoverageItem[];
  total: number;
  covered: number;
  partial: number;
  flawed: number;
  uncovered: number;
  coveragePercent: number;
}

export type ParsedDocumentDraft = Omit<ReferenceDocument, 'sessionId'>;

export interface ReferenceExcerpt {
  fileName: string;
  location: string;
  text: string;
}

export interface RawDocumentSection {
  location: string;
  text: string;
}

function normalizeWhitespace(input: string): string {
  return input
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function splitLongText(text: string, maxChars: number, overlap: number): string[] {
  const clean = normalizeWhitespace(text);
  if (clean.length <= maxChars) return clean ? [clean] : [];

  const result: string[] = [];
  let cursor = 0;

  while (cursor < clean.length) {
    let end = Math.min(clean.length, cursor + maxChars);
    if (end < clean.length) {
      // Prefer breaking on paragraph, sentence punctuation, or whitespace near the end
      const windowStart = Math.max(cursor + Math.floor(maxChars * 0.55), cursor);
      const slice = clean.slice(windowStart, end);
      const breakCandidates = [
        slice.lastIndexOf('\n\n'),
        slice.lastIndexOf('\n'),
        slice.lastIndexOf('。'),
        slice.lastIndexOf('！'),
        slice.lastIndexOf('？'),
        slice.lastIndexOf('. '),
        slice.lastIndexOf('；'),
        slice.lastIndexOf('; '),
      ];
      const best = Math.max(...breakCandidates);
      if (best > 0) {
        end = windowStart + best + 1;
      }
    }

    const piece = clean.slice(cursor, end).trim();
    if (piece) result.push(piece);
    if (end >= clean.length) break;
    cursor = Math.max(end - overlap, cursor + 1);
  }

  return result;
}

/**
 * Converts page/section-level extracted text into balanced, location-tagged chunks
 * suitable for lightweight local IndexedDB storage and targeted Examiner retrieval.
 */
export function chunkDocumentSections(
  documentId: string,
  sections: RawDocumentSection[],
  options: { maxChunkChars?: number; overlapChars?: number } = {}
): DocumentChunk[] {
  const maxChunkChars = options.maxChunkChars ?? 750;
  const overlapChars = options.overlapChars ?? 80;
  const chunks: DocumentChunk[] = [];
  let index = 0;

  for (const section of sections) {
    const clean = normalizeWhitespace(section.text);
    if (!clean) continue;

    const pieces = splitLongText(clean, maxChunkChars, overlapChars);
    pieces.forEach((piece, partIdx) => {
      chunks.push({
        id: `${documentId}_ch${index + 1}`,
        documentId,
        index,
        location: pieces.length > 1 && partIdx > 0 ? `${section.location}（续${partIdx}）` : section.location,
        text: piece,
      });
      index += 1;
    });
  }

  return chunks;
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

/**
 * Pure XML extractor for Office Open XML (`word/document.xml`).
 * Preserves Word heading sections so Examiner citations point to readable section names.
 */
export function extractDocxSectionsFromXml(xml: string): RawDocumentSection[] {
  const paragraphRegex = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
  const sections: RawDocumentSection[] = [];
  let currentHeading = '文档正文';
  let currentLines: string[] = [];
  let sectionCounter = 0;

  const flushSection = () => {
    const body = currentLines.join('\n').trim();
    if (!body) return;
    sectionCounter += 1;
    const location =
      currentHeading === '文档正文' && sectionCounter === 1
        ? '正文'
        : currentHeading === '文档正文'
          ? `第 ${sectionCounter} 部分`
          : currentHeading;
    sections.push({ location, text: body });
    currentLines = [];
  };

  let match: RegExpExecArray | null;
  while ((match = paragraphRegex.exec(xml)) !== null) {
    const pXml = match[1];
    const styleMatch = /<w:pStyle\b[^>]*w:val="([^"]+)"/i.exec(pXml);
    const styleVal = styleMatch?.[1] ?? '';
    const isHeading = /^(heading\s*[1-6]|title|subtitle|标题|副标题|[1-6])$/i.test(styleVal.trim());

    // Extract text runs, tabs, and line breaks cleanly
    const withBreaks = pXml
      .replace(/<w:tab\b[^>]*\/>/g, ' ')
      .replace(/<w:(?:br|cr)\b[^>]*\/>/g, '\n');

    const textParts: string[] = [];
    const textRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = textRegex.exec(withBreaks)) !== null) {
      textParts.push(decodeXmlEntities(tMatch[1]));
    }

    const line = textParts.join('').replace(/[ \t]+/g, ' ').trim();
    if (!line) continue;

    if (isHeading && line.length <= 60) {
      flushSection();
      currentHeading = line;
    } else {
      currentLines.push(line);
    }
  }

  flushSection();
  return sections;
}

/**
 * Unzips and parses a `.docx` binary buffer 100% locally using `fflate`.
 */
export function parseDocxArrayBuffer(
  input: ArrayBuffer | Uint8Array,
  fileName: string
): ParsedDocumentDraft {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes);
  } catch {
    throw new Error(`无法解压 Word 文档「${fileName}」，请确认文件未损坏且为标准 .docx 格式。`);
  }

  const docXmlBytes = entries['word/document.xml'];
  if (!docXmlBytes) {
    throw new Error(`「${fileName}」中未找到有效的 Word 正文内容（word/document.xml）。`);
  }

  const xml = strFromU8(docXmlBytes);
  const sections = extractDocxSectionsFromXml(xml);
  const id = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const chunks = chunkDocumentSections(id, sections);

  if (chunks.length === 0) {
    throw new Error(`未能从「${fileName}」中提取到可用文字内容（文档可能仅包含图片或为空）。`);
  }

  const totalChars = chunks.reduce((sum, ch) => sum + ch.text.length, 0);
  const sourceMarkdown = sections
    .map((s) => `## ${s.location}\n\n${s.text}`)
    .join('\n\n');
  return {
    id,
    fileName,
    fileType: 'docx',
    totalChars,
    chunks,
    sourceMarkdown,
    createdAt: Date.now(),
  };
}

/**
 * Extracts text paragraphs from an Office Open XML PowerPoint slide or notes XML (`<a:p>`).
 */
export function extractPptxTextFromSlideXml(xml: string, options?: { skipBareNumbers?: boolean }): string {
  const skipBareNumbers = Boolean(options?.skipBareNumbers);
  const paragraphRegex = /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g;
  const lines: string[] = [];

  let match: RegExpExecArray | null;
  while ((match = paragraphRegex.exec(xml)) !== null) {
    const pXml = match[1]
      .replace(/<a:tab\b[^>]*\/>/g, ' ')
      .replace(/<a:br\b[^>]*\/>/g, '\n');

    const textParts: string[] = [];
    const textRegex = /<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = textRegex.exec(pXml)) !== null) {
      textParts.push(decodeXmlEntities(tMatch[1]));
    }
    const line = textParts.join('').replace(/[ \t]+/g, ' ').trim();
    if (!line) continue;
    if (skipBareNumbers && /^\d+$/.test(line)) continue;
    lines.push(line);
  }

  return lines.join('\n').trim();
}

/**
 * Unzips and parses a `.pptx` presentation locally using `fflate`.
 * Preserves slide numbering and appends speaker notes when present.
 */
export function parsePptxArrayBuffer(
  input: ArrayBuffer | Uint8Array,
  fileName: string
): ParsedDocumentDraft {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes);
  } catch {
    throw new Error(`无法解压 PPT 课件「${fileName}」，请确认文件未损坏且为标准 .pptx 格式。`);
  }

  const slideEntries = Object.keys(entries)
    .map((key) => {
      const m = /^ppt\/slides\/slide(\d+)\.xml$/i.exec(key);
      return m ? { key, index: Number.parseInt(m[1], 10) } : null;
    })
    .filter((item): item is { key: string; index: number } => Boolean(item && Number.isFinite(item.index)))
    .sort((a, b) => a.index - b.index);

  if (slideEntries.length === 0) {
    throw new Error(`「${fileName}」中未找到有效的幻灯片内容（ppt/slides/slide*.xml）。`);
  }

  const sections: RawDocumentSection[] = [];
  const pageTexts: Array<{ page: number; text: string }> = [];
  const mdParts: string[] = [];

  for (const slide of slideEntries) {
    const slideXml = strFromU8(entries[slide.key]);
    const slideText = extractPptxTextFromSlideXml(slideXml);
    const notesKey =
      Object.keys(entries).find(
        (k) => k.toLowerCase() === `ppt/notesslides/notesslide${slide.index}.xml`
      ) ?? null;
    const notesText = notesKey
      ? extractPptxTextFromSlideXml(strFromU8(entries[notesKey]), { skipBareNumbers: true })
      : '';

    const combined = notesText
      ? slideText
        ? `${slideText}\n\n> 备注：${notesText}`
        : `> 备注：${notesText}`
      : slideText;

    pageTexts.push({ page: slide.index, text: combined });
    if (combined.trim()) {
      const location = `第 ${slide.index} 页`;
      sections.push({ location, text: combined });
      mdParts.push(`## ${location}\n\n${combined}`);
    }
  }

  const id = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const chunks = chunkDocumentSections(id, sections);
  if (chunks.length === 0) {
    throw new Error(`未能从「${fileName}」中提取到可用文字内容（课件可能仅包含图片或为空）。`);
  }

  const totalChars = chunks.reduce((sum, ch) => sum + ch.text.length, 0);
  return {
    id,
    fileName,
    fileType: 'pptx',
    pageCount: slideEntries.length,
    totalChars,
    chunks,
    pageTexts,
    sourceMarkdown: mdParts.join('\n\n---\n\n'),
    createdAt: Date.now(),
  };
}

/**
 * Splits plain text / Markdown files into heading-aware sections.
 */
export function parsePlainTextContent(text: string, fileName: string): ParsedDocumentDraft {
  const clean = normalizeWhitespace(text);
  const id = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  if (!clean) {
    throw new Error(`「${fileName}」内容为空。`);
  }

  const lines = clean.split('\n');
  const sections: RawDocumentSection[] = [];
  let currentHeading = '笔记正文';
  let buffer: string[] = [];

  const flush = () => {
    const body = buffer.join('\n').trim();
    if (body) {
      sections.push({ location: currentHeading, text: body });
      buffer = [];
    }
  };

  for (const line of lines) {
    const hMatch = /^#{1,4}\s+(.+)$/.exec(line.trim());
    if (hMatch) {
      flush();
      currentHeading = hMatch[1].trim().slice(0, 48);
    } else {
      buffer.push(line);
    }
  }
  flush();

  const chunks = chunkDocumentSections(id, sections);
  const totalChars = chunks.reduce((sum, ch) => sum + ch.text.length, 0);
  return {
    id,
    fileName,
    fileType: 'text',
    totalChars,
    chunks,
    sourceMarkdown: clean,
    createdAt: Date.now(),
  };
}

/**
 * Bilingual lightweight tokenizer for zero-backend local chunk retrieval:
 * - Lowercase ASCII words/identifiers (len >= 2)
 * - CJK bigrams + unigrams (captures Chinese technical compounds accurately)
 */
export function tokenizeForSearch(text: string): string[] {
  const lower = text.toLowerCase();
  const tokens: string[] = [];

  const ascii = lower.match(/[a-z0-9_]{2,}/g);
  if (ascii) tokens.push(...ascii);

  const cjkRuns = lower.match(/[\u4e00-\u9fff]+/g);
  if (cjkRuns) {
    for (const run of cjkRuns) {
      if (run.length === 1) {
        tokens.push(run);
        continue;
      }
      for (let i = 0; i < run.length - 1; i += 1) {
        tokens.push(run.slice(i, i + 2));
      }
    }
  }
  return tokens;
}

/**
 * Retrieves the top-K most relevant document excerpts for a given exam question / diagnosis query
 * using lightweight IDF-weighted lexical scoring — zero vector DB or network needed.
 */
export function retrieveRelevantExcerpts(
  documents: ReferenceDocument[],
  query: string,
  topK = 3
): ReferenceExcerpt[] {
  const pool: Array<{ fileName: string; chunk: DocumentChunk; tokens: Map<string, number> }> = [];
  const docFreq = new Map<string, number>();

  for (const doc of documents) {
    for (const chunk of doc.chunks) {
      const toks = tokenizeForSearch(`${chunk.location} ${chunk.text}`);
      const tf = new Map<string, number>();
      for (const tok of toks) {
        tf.set(tok, (tf.get(tok) ?? 0) + 1);
      }
      for (const uniq of tf.keys()) {
        docFreq.set(uniq, (docFreq.get(uniq) ?? 0) + 1);
      }
      pool.push({ fileName: doc.fileName, chunk, tokens: tf });
    }
  }

  if (pool.length === 0) return [];

  const queryTokens = Array.from(new Set(tokenizeForSearch(query)));
  const totalDocs = pool.length;

  const scored = pool.map((entry) => {
    let score = 0;
    for (const qt of queryTokens) {
      const count = entry.tokens.get(qt) ?? 0;
      if (count > 0) {
        const df = docFreq.get(qt) ?? 1;
        const idf = Math.log((totalDocs + 1) / (df + 0.5)) + 1;
        // Weight longer / ASCII technical terms slightly higher
        const lenBoost = qt.length >= 3 ? 1.3 : 1;
        score += (1 + Math.log(count)) * idf * lenBoost;
      }
    }
    return { entry, score };
  });

  scored.sort((a, b) => b.score - a.score || a.entry.chunk.index - b.entry.chunk.index);

  const positive = scored.filter((s) => s.score > 0).slice(0, topK);
  const picked = positive.length > 0 ? positive : scored.slice(0, Math.min(2, topK));

  return picked.map(({ entry }) => ({
    fileName: entry.fileName,
    location: entry.chunk.location,
    text: entry.chunk.text.slice(0, 650),
  }));
}

/**
 * Builds a balanced, location-annotated study digest across all attached documents + manual notes
 * while strictly capping character length to stay lightweight and token-efficient.
 */
export function buildStudyMaterialDigest(
  documents: Array<Pick<ReferenceDocument, 'fileName' | 'chunks'>>,
  manualNotes = '',
  maxChars = 6500
): string {
  const parts: string[] = [];
  let used = 0;

  const trimmedNotes = manualNotes.trim();
  if (trimmedNotes) {
    const notesBlock = `[老师补充笔记]\n${trimmedNotes.slice(0, Math.min(2200, maxChars))}`;
    parts.push(notesBlock);
    used += notesBlock.length;
  }

  const allEntries: Array<{ fileName: string; location: string; text: string }> = [];
  for (const doc of documents) {
    for (const ch of doc.chunks) {
      allEntries.push({ fileName: doc.fileName, location: ch.location, text: ch.text });
    }
  }

  if (allEntries.length === 0) return parts.join('\n\n');

  const remainingBudget = Math.max(1000, maxChars - used);
  const estPerChunk = 680;
  const targetCount = Math.max(1, Math.min(allEntries.length, Math.floor(remainingBudget / estPerChunk)));

  // Stratified sampling across the full document so start, middle, and end chapters are all represented
  const selectedIndices = new Set<number>();
  if (targetCount >= allEntries.length) {
    for (let i = 0; i < allEntries.length; i += 1) selectedIndices.add(i);
  } else {
    for (let k = 0; k < targetCount; k += 1) {
      const idx = Math.round((k * (allEntries.length - 1)) / Math.max(1, targetCount - 1));
      selectedIndices.add(idx);
    }
  }

  for (const idx of Array.from(selectedIndices).sort((a, b) => a - b)) {
    const item = allEntries[idx];
    const block = `[来源：${item.fileName} · ${item.location}]\n${item.text}`;
    if (used + block.length > maxChars && parts.length > 0) break;
    parts.push(block);
    used += block.length + 2;
  }

  return parts.join('\n\n');
}

function jaccardAndRecallScore(queryTokens: Set<string>, targetTokens: Set<string>): number {
  if (queryTokens.size === 0 || targetTokens.size === 0) return 0;
  let overlap = 0;
  for (const t of queryTokens) {
    if (targetTokens.has(t)) overlap += 1;
  }
  if (overlap === 0) return 0;
  const recall = overlap / queryTokens.size;
  const precision = overlap / targetTokens.size;
  return recall * 0.72 + precision * 0.28;
}

/**
 * Deterministically compares the document's extracted outline key points against
 * the student's live explicit Brain Graph — zero extra LLM calls per turn!
 */
export function computeDocumentCoverage(
  documents: ReferenceDocument[],
  brain: ApprenticeBrain
): DocumentCoverageSummary {
  const items: DocumentCoverageItem[] = [];

  const conceptEntries = brain.concepts.map((c) => ({
    concept: c,
    labelLower: c.label.trim().toLowerCase(),
    tokens: new Set(tokenizeForSearch(`${c.label} ${c.understanding}`)),
  }));

  const conceptStatusById = new Map(brain.concepts.map((c) => [c.id, c.status]));

  const ruleEntries = brain.rules.map((r) => ({
    rule: r,
    tokens: new Set(tokenizeForSearch(`${r.statement} ${r.condition}`)),
  }));

  for (const doc of documents) {
    const outline = doc.outline ?? [];
    for (const kp of outline) {
      const titleLower = kp.title.trim().toLowerCase();
      const titleTokens = new Set(tokenizeForSearch(kp.title));
      const fullTokens = new Set(tokenizeForSearch(`${kp.title} ${kp.summary}`));

      let bestConcept: { id: string; label: string; status: 'vague' | 'flawed' | 'solid'; score: number } | null = null;

      for (const entry of conceptEntries) {
        const directSubstring =
          titleLower.length >= 2 &&
          entry.labelLower.length >= 2 &&
          (entry.labelLower.includes(titleLower) || titleLower.includes(entry.labelLower));
        const titleSim = jaccardAndRecallScore(titleTokens, entry.tokens);
        const fullSim = jaccardAndRecallScore(fullTokens, entry.tokens);
        const score = Math.max(directSubstring ? 0.85 : 0, titleSim * 0.95, fullSim);

        if (score >= 0.28 && (!bestConcept || score > bestConcept.score)) {
          bestConcept = {
            id: entry.concept.id,
            label: entry.concept.label,
            status: entry.concept.status,
            score,
          };
        }
      }

      let bestRule: { id: string; hasBoundary: boolean; hasFlawedConcept: boolean; score: number } | null = null;
      for (const entry of ruleEntries) {
        const titleSim = jaccardAndRecallScore(titleTokens, entry.tokens);
        const fullSim = jaccardAndRecallScore(fullTokens, entry.tokens);
        const score = Math.max(titleSim * 0.9, fullSim);
        if (score >= 0.26 && (!bestRule || score > bestRule.score)) {
          const hasFlawedConcept = entry.rule.relatedConceptIds.some(
            (cid) => conceptStatusById.get(cid) === 'flawed'
          );
          bestRule = {
            id: entry.rule.id,
            hasBoundary: !entry.rule.condition.includes('未说明'),
            hasFlawedConcept,
            score,
          };
        }
      }

      let status: CoverageStatus = 'uncovered';
      let matchedNodeId: string | undefined;
      let matchedLabel: string | undefined;

      if (bestConcept) {
        matchedNodeId = bestConcept.id;
        matchedLabel = bestConcept.label;
        if (bestConcept.status === 'flawed') {
          status = 'flawed';
        } else if (bestConcept.status === 'solid') {
          status = 'covered';
        } else {
          status = 'partial';
        }
      } else if (bestRule) {
        matchedNodeId = bestRule.id;
        if (bestRule.hasFlawedConcept) {
          status = 'flawed';
        } else if (bestRule.hasBoundary && bestRule.score >= 0.42) {
          status = 'covered';
        } else {
          status = 'partial';
        }
      }

      items.push({
        id: `${doc.id}_${kp.id}`,
        documentId: doc.id,
        fileName: doc.fileName,
        title: kp.title,
        summary: kp.summary,
        location: kp.location,
        status,
        matchedNodeId,
        matchedLabel,
      });
    }
  }

  const total = items.length;
  const covered = items.filter((i) => i.status === 'covered').length;
  const partial = items.filter((i) => i.status === 'partial').length;
  const flawed = items.filter((i) => i.status === 'flawed').length;
  const uncovered = items.filter((i) => i.status === 'uncovered').length;
  const coveragePercent =
    total === 0
      ? 0
      : Math.round(((covered + partial * 0.5 + flawed * 0.2) / total) * 100);

  return {
    items,
    total,
    covered,
    partial,
    flawed,
    uncovered,
    coveragePercent,
  };
}
