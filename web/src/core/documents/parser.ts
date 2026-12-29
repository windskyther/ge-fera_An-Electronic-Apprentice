import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  chunkDocumentSections,
  parseDocxArrayBuffer,
  parsePlainTextContent,
  parsePptxArrayBuffer,
  type ParsedDocumentDraft,
  type RawDocumentSection,
} from './chunker.js';

export const ACCEPTED_DOCUMENT_EXTENSIONS = '.pdf,.docx,.pptx,.txt,.md';
const MAX_PDF_PAGES = 120;

export function isSupportedDocumentFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    lower.endsWith('.pdf') ||
    lower.endsWith('.docx') ||
    lower.endsWith('.pptx') ||
    lower.endsWith('.txt') ||
    lower.endsWith('.md')
  );
}

export function stripDocumentExtension(fileName: string): string {
  return fileName.replace(/\.(pdf|docx|pptx|txt|md)$/i, '').trim();
}

let pdfjsLoaderPromise: Promise<typeof import('pdfjs-dist')> | null = null;

async function loadPdfJs(): Promise<typeof import('pdfjs-dist')> {
  if (!pdfjsLoaderPromise) {
    pdfjsLoaderPromise = (async () => {
      const pdfjs = await import('pdfjs-dist');
      const resolvedUrl =
        typeof pdfWorkerUrl === 'string' && pdfWorkerUrl.length > 0
          ? new URL(pdfWorkerUrl, window.location.href).href
          : new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href;
      pdfjs.GlobalWorkerOptions.workerSrc = resolvedUrl;
      return pdfjs;
    })().catch((err) => {
      pdfjsLoaderPromise = null;
      throw err;
    });
  }
  return pdfjsLoaderPromise;
}

interface PdfTextItemLike {
  str?: string;
  hasEOL?: boolean;
  transform?: number[];
}

function reconstructPageText(items: PdfTextItemLike[]): string {
  const lines: string[] = [];
  let currentLine = '';
  let lastY: number | null = null;

  for (const item of items) {
    const text = typeof item.str === 'string' ? item.str : '';
    const y = Array.isArray(item.transform) ? item.transform[5] : null;

    if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
      if (currentLine.trim()) lines.push(currentLine.trim());
      currentLine = text;
    } else {
      if (currentLine && text && !currentLine.endsWith(' ') && !text.startsWith(' ')) {
        // Insert space between ASCII words without breaking Chinese characters
        const prevChar = currentLine[currentLine.length - 1];
        const nextChar = text[0];
        const needsSpace = /[A-Za-z0-9]/.test(prevChar) && /[A-Za-z0-9]/.test(nextChar);
        currentLine += needsSpace ? ` ${text}` : text;
      } else {
        currentLine += text;
      }
    }

    if (item.hasEOL) {
      if (currentLine.trim()) lines.push(currentLine.trim());
      currentLine = '';
      lastY = null;
    } else if (y !== null) {
      lastY = y;
    }
  }

  if (currentLine.trim()) lines.push(currentLine.trim());
  return lines.join('\n');
}

async function parsePdfFile(file: File): Promise<ParsedDocumentDraft> {
  const pdfjs = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data });
  const pdf = await loadingTask.promise;

  const totalPages = pdf.numPages;
  const pagesToRead = Math.min(totalPages, MAX_PDF_PAGES);
  const sections: RawDocumentSection[] = [];
  const pageTexts: Array<{ page: number; text: string }> = [];
  let lowTextPages = 0;

  for (let p = 1; p <= pagesToRead; p += 1) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const pageText = reconstructPageText(content.items as PdfTextItemLike[]);
    pageTexts.push({ page: p, text: pageText });
    if (pageText.replace(/\s+/g, '').length < 20) {
      lowTextPages += 1;
    }
    if (pageText.trim()) {
      sections.push({
        location: `第 ${p} 页`,
        text: pageText,
      });
    }
  }

  const id = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const chunks = chunkDocumentSections(id, sections);
  const totalChars = chunks.reduce((sum, ch) => sum + ch.text.length, 0);

  if (chunks.length === 0 || totalChars < 30) {
    throw new Error(
      `未能从「${file.name}」提取到足够文字（疑似纯图片/扫描版 PDF），请先做文字识别（OCR）或直接粘贴文字要点。`
    );
  }

  const warnings: string[] = [];
  if (lowTextPages > 0) {
    warnings.push(`${lowTextPages}/${pagesToRead} 页疑似图片或空白页`);
  }
  if (totalPages > MAX_PDF_PAGES) {
    warnings.push(`文档共 ${totalPages} 页，已截取前 ${MAX_PDF_PAGES} 页`);
  }

  return {
    id,
    fileName: file.name,
    fileType: 'pdf',
    pageCount: totalPages,
    totalChars,
    scannedPagesWarning: warnings.length > 0 ? warnings.join('；') : undefined,
    chunks,
    pageTexts,
    createdAt: Date.now(),
  };
}

export interface ParsedDocumentWithBinary {
  draft: ParsedDocumentDraft;
  binaryBlob?: {
    blob: Blob;
    mimeType: string;
    size: number;
  };
}

/**
 * Parses uploaded files locally AND retains the raw PDF Blob so the interactive Reader
 * can render authentic PDF pages on Canvas across browser refreshes.
 */
export async function parseUploadedFileWithBinary(
  file: File
): Promise<ParsedDocumentWithBinary> {
  const draft = await parseUploadedFile(file);
  if (draft.fileType === 'pdf') {
    const buffer = await file.arrayBuffer();
    const blob = new Blob([buffer], { type: file.type || 'application/pdf' });
    return {
      draft,
      binaryBlob: {
        blob,
        mimeType: blob.type,
        size: blob.size,
      },
    };
  }
  return { draft };
}

/**
 * Parses `.pdf`, `.docx`, `.txt`, or `.md` 100% locally in Browser / Tauri Desktop.
 */
export async function parseUploadedFile(file: File): Promise<ParsedDocumentDraft> {
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.doc')) {
    throw new Error('暂不支持旧版 .doc 格式，请在 Word 或 WPS 中另存为 .docx 或 PDF 后上传。');
  }
  if (lower.endsWith('.ppt')) {
    throw new Error('暂不支持旧版 .ppt 格式，请在 PowerPoint 或 WPS 中另存为 .pptx 或 PDF 后上传。');
  }
  if (lower.endsWith('.pdf')) {
    return parsePdfFile(file);
  }
  if (lower.endsWith('.docx')) {
    const buf = await file.arrayBuffer();
    return parseDocxArrayBuffer(buf, file.name);
  }
  if (lower.endsWith('.pptx')) {
    const buf = await file.arrayBuffer();
    return parsePptxArrayBuffer(buf, file.name);
  }
  if (lower.endsWith('.txt') || lower.endsWith('.md')) {
    const text = await file.text();
    return parsePlainTextContent(text, file.name);
  }

  throw new Error(`不支持的文件类型「${file.name}」，请上传 PDF、Word（.docx）、PPT（.pptx）或 TXT/Markdown 文件。`);
}
