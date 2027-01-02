import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Edit3,
  Eye,
  GraduationCap,
  Loader2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { applyUncertainSpanFix, type StudyCapture, type UncertainSpanItem } from '@core/index.js';
import { useI18n } from '../../i18n/index.js';
import { RichStudyText } from '../RichText/RichStudyText.js';

interface CaptureReviewDrawerProps {
  capture: StudyCapture | null;
  streamingCapture?: {
    title: string;
    mediaDataUrl?: string;
    markdown: string;
  } | null;
  isLaunchingApprentice?: boolean;
  onClose: () => void;
  onUpdate: (
    captureId: string,
    patch: Partial<
      Pick<StudyCapture, 'title' | 'extractedMarkdown' | 'uncertainSpans' | 'uncertainDetails' | 'verified'>
    >
  ) => Promise<void>;
  onLaunchApprentice: (captureId: string) => Promise<void>;
}

export function CaptureReviewDrawer({
  capture,
  streamingCapture = null,
  isLaunchingApprentice = false,
  onClose,
  onUpdate,
  onLaunchApprentice,
}: CaptureReviewDrawerProps) {
  const { t } = useI18n();
  const [renderedCapture, setRenderedCapture] = useState<StudyCapture | null>(capture);
  const [isClosing, setIsClosing] = useState(false);
  const closeTimerRef = useRef<number | null>(null);
  const lastLoadedKeyRef = useRef<string | null>(null);

  const [title, setTitle] = useState('');
  const [markdown, setMarkdown] = useState('');
  const [details, setDetails] = useState<UncertainSpanItem[]>([]);
  const [tab, setTab] = useState<'preview' | 'edit'>('preview');
  const [zoomed, setZoomed] = useState(false);
  const [saving, setSaving] = useState(false);

  // Keep rendered copy alive during slide-out exit animation; avoid wiping unsaved edits on focus sync
  useEffect(() => {
    if (capture) {
      if (closeTimerRef.current) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      setIsClosing(false);
      setRenderedCapture(capture);
      const nextKey = `${capture.id}:${capture.updatedAt}`;
      if (lastLoadedKeyRef.current !== nextKey) {
        lastLoadedKeyRef.current = nextKey;
        setTitle(capture.title);
        setMarkdown(capture.extractedMarkdown);
        const fallbackDetails: UncertainSpanItem[] =
          capture.uncertainDetails && capture.uncertainDetails.length > 0
            ? capture.uncertainDetails
            : capture.uncertainSpans.map((snippet) => ({ snippet, reason: '' }));
        setDetails(fallbackDetails);
        setZoomed(false);
      }
    } else if (renderedCapture) {
      lastLoadedKeyRef.current = null;
      setIsClosing(true);
      closeTimerRef.current = window.setTimeout(() => {
        setRenderedCapture(null);
        setIsClosing(false);
        closeTimerRef.current = null;
      }, 240);
    }
    return () => {
      if (closeTimerRef.current) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, [capture]);

  const requestClose = useCallback(() => {
    if (isClosing || !renderedCapture) return;
    setIsClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setRenderedCapture(null);
      setIsClosing(false);
      onClose();
    }, 240);
  }, [isClosing, onClose, renderedCapture]);

  useEffect(() => {
    if (!renderedCapture) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        requestClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [renderedCapture, requestClose]);

  if (!renderedCapture && streamingCapture) {
    return (
      <div className="animate-ea-fade-in fixed inset-0 z-50 flex justify-end bg-[#1c1917]/25 backdrop-blur-[1px]">
        <div
          onClick={(e) => e.stopPropagation()}
          className="animate-gf-drawer-right flex h-full w-full max-w-xl flex-col border-l border-[#e7e0d9] bg-[#faf6f2] shadow-2xl"
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#e7e0d9] bg-white px-5 py-3.5">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <span className="truncate text-sm font-semibold text-[#1c1917]">
                {streamingCapture.title}
              </span>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-teal-50 border border-teal-200/80 px-2.5 py-0.5 text-[11px] font-medium text-teal-800">
                <Loader2 className="h-3 w-3 animate-spin" />
                {t.captureStreamingBadge}
              </span>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            {streamingCapture.mediaDataUrl && (
              <div className="overflow-hidden rounded-2xl border border-[#e7e0d9] bg-[#1c1917]/5">
                <img
                  src={streamingCapture.mediaDataUrl}
                  alt={streamingCapture.title}
                  className="block h-56 w-full object-contain"
                />
              </div>
            )}
            <div className="rounded-2xl border border-[#e7e0d9] bg-white p-4 copilot-card-shadow">
              {streamingCapture.markdown ? (
                <div className="space-y-1.5">
                  <RichStudyText content={streamingCapture.markdown} compact />
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#1c1917]/60 animate-pulse" />
                </div>
              ) : (
                <div className="flex items-center gap-1.5 py-3">
                  <span className="ea-dot-1 h-1.5 w-1.5 rounded-full bg-[#1c1917]" />
                  <span className="ea-dot-2 h-1.5 w-1.5 rounded-full bg-[#1c1917]" />
                  <span className="ea-dot-3 h-1.5 w-1.5 rounded-full bg-[#1c1917]" />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!renderedCapture) return null;

  const activeId = renderedCapture.id;
  const pendingCount = details.length;
  const isVerified = renderedCapture.verified && pendingCount === 0;

  const persistChanges = async (
    nextTitle: string,
    nextMarkdown: string,
    nextDetails: UncertainSpanItem[],
    nextVerified?: boolean
  ) => {
    setSaving(true);
    try {
      await onUpdate(activeId, {
        title: nextTitle.trim() || renderedCapture.title,
        extractedMarkdown: nextMarkdown,
        uncertainDetails: nextDetails,
        uncertainSpans: nextDetails.map((d) => d.snippet),
        verified: nextVerified ?? (nextDetails.length === 0 ? true : renderedCapture.verified),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleApplySuggestion = async (item: UncertainSpanItem) => {
    const replacement = item.suggestion?.trim() || item.snippet;
    const fixed = applyUncertainSpanFix(markdown, details, item.snippet, replacement);
    setMarkdown(fixed.markdown);
    setDetails(fixed.details);
    await persistChanges(title, fixed.markdown, fixed.details, fixed.details.length === 0);
  };

  const handleDismissUncertain = async (snippet: string) => {
    const nextDetails = details.filter((d) => d.snippet !== snippet);
    setDetails(nextDetails);
    await persistChanges(title, markdown, nextDetails, nextDetails.length === 0);
  };

  const handleVerifyAll = async () => {
    setDetails([]);
    await persistChanges(title, markdown, [], true);
  };

  const handleQuiz = async () => {
    await persistChanges(title, markdown, details, isVerified);
    await onLaunchApprentice(activeId);
  };

  return (
    <div
      onClick={requestClose}
      className={`fixed inset-0 z-50 flex justify-end bg-[#1c1917]/25 backdrop-blur-[1px] ${
        isClosing ? 'animate-gf-backdrop-out pointer-events-none' : 'animate-ea-fade-in'
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex h-full w-full max-w-xl flex-col border-l border-[#e7e0d9] bg-[#faf6f2] shadow-2xl ${
          isClosing ? 'animate-gf-drawer-out-right' : 'animate-gf-drawer-right'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[#e7e0d9] bg-white px-5 py-3.5 shrink-0">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => void persistChanges(title, markdown, details)}
              aria-label={t.captureInspectTitle}
              className="min-w-0 flex-1 truncate rounded-lg bg-transparent px-1.5 py-0.5 text-sm font-semibold text-[#1c1917] focus:bg-[#faf6f2] focus:outline-none"
            />
            {pendingCount > 0 ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                <AlertTriangle className="h-3 w-3" />
                {t.capturePendingCount(pendingCount)}
              </span>
            ) : (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800">
                <CheckCircle2 className="h-3 w-3" />
                {t.captureVerifiedBadge}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={requestClose}
            className="rounded-full p-1.5 text-[#78716c] hover:bg-[#f3eeea] hover:text-[#1c1917] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Original photo viewer */}
          {renderedCapture.mediaDataUrl && (
            <div className="relative overflow-hidden rounded-2xl border border-[#e7e0d9] bg-[#1c1917]/5">
              <div className={zoomed ? 'max-h-[420px] overflow-auto' : 'max-h-56 overflow-hidden'}>
                <img
                  src={renderedCapture.mediaDataUrl}
                  alt={title}
                  onClick={() => setZoomed((z) => !z)}
                  title={t.captureZoomHint}
                  className={`block transition-all duration-200 ${
                    zoomed
                      ? 'w-[165%] max-w-none cursor-zoom-out'
                      : 'h-56 w-full object-contain cursor-zoom-in'
                  }`}
                />
              </div>
              <button
                type="button"
                onClick={() => setZoomed((z) => !z)}
                className="absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-full bg-[#1c1917]/75 px-2.5 py-1 text-[11px] text-white backdrop-blur-xs hover:bg-[#1c1917] cursor-pointer"
              >
                {zoomed ? <ZoomOut className="h-3 w-3" /> : <ZoomIn className="h-3 w-3" />}
              </button>
            </div>
          )}

          {/* Yellow uncertain span review cards */}
          {details.length > 0 && (
            <div className="space-y-2">
              {details.map((item) => (
                <div
                  key={item.snippet}
                  className="rounded-xl border border-amber-300/80 bg-amber-50/90 px-3.5 py-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <code className="rounded bg-amber-200/75 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-amber-950">
                          {item.snippet}
                        </code>
                        {item.suggestion && item.suggestion !== item.snippet && (
                          <>
                            <span className="text-amber-700">→</span>
                            <code className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-900">
                              {item.suggestion}
                            </code>
                          </>
                        )}
                      </div>
                      {item.reason && (
                        <p className="text-[11px] leading-relaxed text-amber-900/85">{item.reason}</p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {item.suggestion && item.suggestion !== item.snippet && (
                        <button
                          type="button"
                          onClick={() => void handleApplySuggestion(item)}
                          className="inline-flex items-center gap-1 rounded-full bg-[#1c1917] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#332e2b] cursor-pointer"
                        >
                          <Check className="h-3 w-3" />
                          {t.captureApplyFix}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDismissUncertain(item.snippet)}
                        title={t.captureVerifyBtn}
                        className="rounded-full p-1 text-amber-800/70 hover:bg-amber-200/70 hover:text-amber-950 cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Markdown / LaTeX preview & edit toggle */}
          <div className="overflow-hidden rounded-2xl border border-[#e7e0d9] bg-white copilot-card-shadow">
            <div className="flex items-center justify-between border-b border-[#efeae4] px-3.5 py-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setTab('preview')}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    tab === 'preview'
                      ? 'border-[#1c1917] bg-[#1c1917] text-white'
                      : 'border-transparent text-[#6e6760] hover:bg-[#f5f0eb]'
                  }`}
                >
                  <Eye className="h-3 w-3" />
                  {t.capturePreviewTab}
                </button>
                <button
                  type="button"
                  onClick={() => setTab('edit')}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    tab === 'edit'
                      ? 'border-[#1c1917] bg-[#1c1917] text-white'
                      : 'border-transparent text-[#6e6760] hover:bg-[#f5f0eb]'
                  }`}
                >
                  <Edit3 className="h-3 w-3" />
                  {t.captureEditTab}
                </button>
              </div>
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#9b938b]" />}
            </div>

            {tab === 'preview' ? (
              <div className="p-4">
                <RichStudyText content={markdown} />
              </div>
            ) : (
              <textarea
                rows={12}
                value={markdown}
                onChange={(e) => setMarkdown(e.target.value)}
                onBlur={() => void persistChanges(title, markdown, details)}
                className="w-full resize-y bg-[#faf6f2]/40 p-4 font-mono text-xs leading-relaxed text-[#1c1917] focus:bg-white focus:outline-none"
              />
            )}
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex items-center justify-between gap-2 border-t border-[#e7e0d9] bg-white px-5 py-3.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleVerifyAll()}
            disabled={isVerified || saving}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e0d9] bg-[#faf6f2] px-4 py-2 text-xs font-medium text-[#1c1917] hover:border-[#1c1917] disabled:opacity-45 transition-colors cursor-pointer"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {t.captureVerifyBtn}
          </button>

          <button
            type="button"
            onClick={() => void handleQuiz()}
            disabled={isLaunchingApprentice || saving}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#1c1917] px-5 py-2 text-xs font-medium text-white hover:bg-[#332e2b] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {isLaunchingApprentice ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <GraduationCap className="h-3.5 w-3.5" />
            )}
            {t.captureQuizBtn}
          </button>
        </div>
      </div>
    </div>
  );
}
