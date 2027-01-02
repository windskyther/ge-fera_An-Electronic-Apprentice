import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Edit3,
  Eye,
  FileOutput,
  Loader2,
  Printer,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  buildTraceableStudioArtifact,
  type ArtifactKind,
  type Course,
  type ReferenceDocument,
  type StudyAnnotation,
  type StudyArtifact,
  type StudyCapture,
} from '@core/index.js';
import { useI18n } from '../../i18n/index.js';
import type { StudySession } from '../../store/db.js';
import { RichStudyText } from '../RichText/RichStudyText.js';

export interface StudioPanelProps {
  active: boolean;
  courses: Course[];
  activeCourseId: string | null;
  documents: ReferenceDocument[];
  annotations: StudyAnnotation[];
  captures: StudyCapture[];
  sessions: StudySession[];
  artifacts?: StudyArtifact[];
  onSaveArtifact: (artifact: StudyArtifact) => Promise<void>;
  onPolishArtifact?: (params: {
    artifact: StudyArtifact;
    courseName: string;
  }) => Promise<StudyArtifact>;
}

interface StudioModalProps extends Omit<StudioPanelProps, 'active'> {
  open: boolean;
  onClose: () => void;
}

function collectKatexPrintStyles(): string {
  const chunks: string[] = [];
  try {
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        const rules = sheet.cssRules;
        for (const rule of Array.from(rules)) {
          const text = rule.cssText;
          if (
            text.includes('.katex') ||
            text.includes('@font-face') && /KaTeX/i.test(text)
          ) {
            chunks.push(text);
          }
        }
      } catch {
        // skip cross-origin stylesheets safely
      }
    }
  } catch {
    // ignore stylesheet inspection errors
  }
  return chunks.join('\n');
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function StudioPanel({
  active,
  courses,
  activeCourseId,
  documents,
  annotations,
  captures,
  sessions,
  artifacts = [],
  onSaveArtifact,
  onPolishArtifact,
}: StudioPanelProps) {
  const { lang, t } = useI18n();
  const [selectedCourseId, setSelectedCourseId] = useState(activeCourseId ?? courses[0]?.id ?? '');
  const [kind, setKind] = useState<ArtifactKind>('review_guide');
  const [viewMode, setViewMode] = useState<'preview' | 'edit'>('preview');
  const [draftArtifact, setDraftArtifact] = useState<StudyArtifact | null>(null);
  const [polishing, setPolishing] = useState(false);
  const [polishError, setPolishError] = useState<string | null>(null);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const prevActiveRef = useRef(false);

  const selectedCourse = useMemo(
    () => courses.find((c) => c.id === selectedCourseId) ?? courses[0] ?? null,
    [courses, selectedCourseId]
  );

  const courseArtifacts = useMemo(() => {
    if (!selectedCourse) return [];
    return artifacts
      .filter((a) => a.courseId === selectedCourse.id && a.kind === kind)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [artifacts, selectedCourse, kind]);

  const generate = (course: Course | null, targetKind: ArtifactKind) => {
    if (!course) return;
    const courseDocs = documents.filter((d) => d.courseId === course.id && d.sessionId === '');
    const courseAnns = annotations.filter((a) => a.courseId === course.id);
    const courseCaps = captures.filter((c) => c.courseId === course.id);
    const courseSessions = sessions.filter((s) => s.courseId === course.id);

    const built = buildTraceableStudioArtifact({
      course,
      kind: targetKind,
      documents: courseDocs,
      annotations: courseAnns,
      captures: courseCaps,
      sessions: courseSessions,
      language: lang,
    });
    setPolishError(null);
    setDraftArtifact(built);
    void onSaveArtifact(built);
  };

  const loadOrGenerate = (course: Course | null, targetKind: ArtifactKind) => {
    if (!course) return;
    const existing = artifacts
      .filter((a) => a.courseId === course.id && a.kind === targetKind)
      .sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (existing) {
      setPolishError(null);
      setDraftArtifact(existing);
      return;
    }
    generate(course, targetKind);
  };

  useEffect(() => {
    const wasActive = prevActiveRef.current;
    prevActiveRef.current = active;
    if (!active || wasActive) return;
    const targetId = activeCourseId ?? courses[0]?.id ?? '';
    setSelectedCourseId(targetId);
    setViewMode('preview');
    setPolishError(null);
    const course = courses.find((c) => c.id === targetId) ?? courses[0] ?? null;
    loadOrGenerate(course, kind);
  }, [active]);

  if (!selectedCourse) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center p-6">
        <div className="rounded-2xl border border-[#e7e0d9] bg-white px-6 py-8 text-center text-xs text-[#78716c] copilot-card-shadow">
          {t.studioNoCourses}
        </div>
      </div>
    );
  }

  const handlePolish = async () => {
    if (!draftArtifact || !onPolishArtifact || polishing) return;
    setPolishing(true);
    setPolishError(null);
    try {
      const polished = await onPolishArtifact({
        artifact: draftArtifact,
        courseName: selectedCourse.name,
      });
      setDraftArtifact(polished);
      setViewMode('preview');
    } catch (err) {
      setPolishError(err instanceof Error ? err.message : String(err));
    } finally {
      setPolishing(false);
    }
  };

  const handleExportMd = () => {
    if (!draftArtifact) return;
    const blob = new Blob([draftArtifact.contentMarkdown], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${draftArtifact.title.replace(/[\\/:*?"<>|]/g, '_')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintPdf = () => {
    if (!draftArtifact) return;
    const renderedHtml = previewContainerRef.current?.innerHTML ?? '';
    const win = window.open('', '_blank', 'width=920,height=780');
    if (!win) {
      window.print();
      return;
    }
    const katexCss = collectKatexPrintStyles();
    const fallbackContent = renderedHtml
      ? renderedHtml
      : `<pre>${escapeHtml(draftArtifact.contentMarkdown)}</pre>`;

    win.document.write(
      `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(draftArtifact.title)}</title>` +
        `<style>${katexCss}\n` +
        `@page{margin:16mm 14mm;}\n` +
        `*{box-sizing:border-box;}\n` +
        `body{font-family:Inter,'Microsoft YaHei','PingFang SC',sans-serif;max-width:780px;margin:0 auto;padding:12px 4px;color:#1c1917;background:#fff;line-height:1.72;font-size:13.5px;}\n` +
        `h1,h2,h3,.text-lg,.text-\\[15\\.5px\\]{color:#1c1917;page-break-after:avoid;}\n` +
        `p{margin:0.45em 0;}\n` +
        `ul,ol{margin:0.4em 0 0.6em;padding-left:1.4em;}\n` +
        `li{margin:0.2em 0;}\n` +
        `blockquote{margin:0.75em 0;padding:8px 12px;border-left:3px solid #d97706;background:#fffbeb;border-radius:0 8px 8px 0;color:#44403c;}\n` +
        `table{width:100%;border-collapse:collapse;margin:0.8em 0;font-size:12px;page-break-inside:avoid;}\n` +
        `th,td{border:1px solid #d6cec6;padding:6px 9px;text-align:left;vertical-align:top;}\n` +
        `th{background:#f5f0eb;font-weight:600;}\n` +
        `pre{background:#f7f3ee;border:1px solid #e7e0d9;border-radius:8px;padding:10px 12px;overflow-x:auto;font-family:'JetBrains Mono',Consolas,monospace;font-size:11.5px;white-space:pre-wrap;word-break:break-word;}\n` +
        `code{font-family:'JetBrains Mono',Consolas,monospace;font-size:0.9em;}\n` +
        `svg{max-width:100%;height:auto;}\n` +
        `.gf-code-block button,.gf-mermaid-block button,.gf-math-copy-btn{display:none!important;}\n` +
        `.katex-display{margin:0.65em 0;text-align:center;overflow:visible!important;}\n` +
        `</style></head><body>${fallbackContent}</body></html>`
    );
    win.document.close();
    win.focus();
    window.setTimeout(() => {
      win.print();
    }, 280);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Toolbar */}
      <div className="shrink-0 space-y-2 border-b border-[#e7e0d9] bg-white/75 px-4 sm:px-5 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={selectedCourse.id}
            onChange={(e) => {
              const nextId = e.target.value;
              setSelectedCourseId(nextId);
              const c = courses.find((x) => x.id === nextId) ?? null;
              loadOrGenerate(c, kind);
            }}
            className="max-w-[200px] truncate rounded-lg border border-[#e7e0d9] bg-[#faf6f2] px-2.5 py-1 text-xs font-medium text-[#1c1917] focus:border-[#1c1917] focus:outline-none"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'review_guide', label: t.studioGuide },
                { id: 'mistake_book', label: t.studioMistakes },
                { id: 'report_draft', label: t.studioLab },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setKind(opt.id);
                  loadOrGenerate(selectedCourse, opt.id);
                }}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  kind === opt.id
                    ? 'border-[#1c1917] bg-[#1c1917] text-white'
                    : 'border-[#e7e0d9] bg-white text-[#57534e] hover:border-[#cfc6bd]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {onPolishArtifact && (
            <button
              type="button"
              disabled={!draftArtifact || polishing}
              onClick={() => void handlePolish()}
              className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50/80 px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
            >
              {polishing ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Sparkles className="h-3 w-3" />
              )}
              {polishing ? t.studioPolishing : t.studioPolish}
            </button>
          )}
          <button
            type="button"
            onClick={() => setViewMode((v) => (v === 'preview' ? 'edit' : 'preview'))}
            className="inline-flex items-center gap-1 rounded-full border border-[#e7e0d9] bg-white px-2.5 py-1 text-xs font-medium text-[#44403c] hover:border-[#1c1917] cursor-pointer"
          >
            {viewMode === 'preview' ? <Edit3 className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
            {viewMode === 'preview' ? t.captureEditTab : t.capturePreviewTab}
          </button>
          <button
            type="button"
            disabled={polishing}
            onClick={() => generate(selectedCourse, kind)}
            className="inline-flex items-center gap-1 rounded-full border border-[#e7e0d9] bg-white px-2.5 py-1 text-xs font-medium text-[#44403c] hover:border-[#1c1917] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" />
            {t.studioRegenerate}
          </button>
        </div>
      </div>

      {/* Saved artifact history strip */}
      {courseArtifacts.length > 1 && (
        <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-[#efeae4] bg-[#f7f3ee] px-4 sm:px-5 py-1.5">
          <span className="shrink-0 text-[10.5px] font-medium text-[#9b938b]">
            {t.studioHistoryLabel}:
          </span>
          {courseArtifacts.slice(0, 6).map((art) => {
            const activeItem = draftArtifact?.id === art.id;
            const isPolished = art.id.startsWith('art_pol_');
            const d = new Date(art.updatedAt);
            const label = `${String(d.getMonth() + 1).padStart(2, '0')}/${String(
              d.getDate()
            ).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(
              d.getMinutes()
            ).padStart(2, '0')}`;
            return (
              <button
                key={art.id}
                type="button"
                onClick={() => {
                  setDraftArtifact(art);
                  setPolishError(null);
                }}
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] transition-colors cursor-pointer ${
                  activeItem
                    ? 'border-[#1c1917] bg-[#1c1917] text-white'
                    : 'border-[#e7e0d9] bg-white text-[#6e6760] hover:border-[#cfc6bd]'
                }`}
              >
                <span>{label}</span>
                {isPolished && <span className="font-sans">· {t.studioPolishedBadge}</span>}
              </button>
            );
          })}
        </div>
      )}

      {polishError && (
        <div className="shrink-0 border-b border-rose-200 bg-rose-50/70 px-4 sm:px-5 py-2 text-xs text-rose-800">
          {polishError}
        </div>
      )}

      {/* Scrollable Body */}
      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
        {draftArtifact && (
          <>
            <div
              ref={previewContainerRef}
              className={
                viewMode === 'preview'
                  ? 'rounded-2xl border border-[#e7e0d9] bg-white p-4 sm:p-5 copilot-card-shadow'
                  : 'hidden'
              }
            >
              <RichStudyText content={draftArtifact.contentMarkdown} />
            </div>

            {viewMode === 'edit' && (
              <textarea
                value={draftArtifact.contentMarkdown}
                onChange={(e) => {
                  const updated: StudyArtifact = {
                    ...draftArtifact,
                    contentMarkdown: e.target.value,
                    updatedAt: Date.now(),
                  };
                  setDraftArtifact(updated);
                }}
                onBlur={() => {
                  if (draftArtifact) void onSaveArtifact(draftArtifact);
                }}
                className="h-full min-h-[340px] w-full resize-none rounded-2xl border border-[#e7e0d9] bg-white p-4 font-mono text-xs leading-relaxed text-[#1c1917] focus:border-[#1c1917] focus:outline-none"
              />
            )}
          </>
        )}
      </div>

      {/* Sticky Footer */}
      <div className="flex shrink-0 items-center justify-end gap-2 border-t border-[#e7e0d9] bg-white px-4 sm:px-5 py-3">
        <button
          type="button"
          onClick={handlePrintPdf}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e0d9] bg-[#faf6f2] px-4 py-1.5 text-xs font-medium text-[#1c1917] hover:border-[#1c1917] cursor-pointer"
        >
          <Printer className="h-3.5 w-3.5" />
          {t.studioPrintPdf}
        </button>
        <button
          type="button"
          onClick={handleExportMd}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#1c1917] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#332e2b] cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          {t.studioExportMd}
        </button>
      </div>
    </div>
  );
}

export function StudioModal({
  open,
  onClose,
  ...panelProps
}: StudioModalProps) {
  const { t } = useI18n();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      onClick={onClose}
      className="animate-ea-fade-in fixed inset-0 z-50 flex items-center justify-center bg-[#1c1917]/35 p-3 sm:p-5 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-ea-modal flex h-[min(86vh,740px)] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[#e7e0d9] bg-[#faf6f2] shadow-2xl"
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#e7e0d9] bg-white px-5 py-3.5">
          <div className="flex items-center gap-2">
            <FileOutput className="h-4 w-4 text-violet-700" />
            <h3 className="text-sm font-semibold text-[#1c1917]">{t.studioTitle}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[#78716c] hover:bg-[#f3eeea] hover:text-[#1c1917] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <StudioPanel active={open} {...panelProps} />
      </div>
    </div>
  );
}
