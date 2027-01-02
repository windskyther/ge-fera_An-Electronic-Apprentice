import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../../i18n/index.js';

export interface PreviewImageItem {
  fileName?: string;
  dataUrl: string;
}

const MIN_SCALE = 0.5;
const MAX_SCALE = 3;
const SCALE_STEP = 0.25;

function clampScale(next: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(next * 100) / 100));
}

export function ImagePreviewModal({
  images,
  initialIndex = 0,
  onClose,
  compact = false,
}: {
  images: PreviewImageItem[];
  initialIndex?: number;
  onClose: () => void;
  compact?: boolean;
}) {
  const { t } = useI18n();
  const safeInitial =
    images.length > 0 ? Math.min(Math.max(initialIndex, 0), images.length - 1) : 0;
  const [index, setIndex] = useState(safeInitial);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const suppressBackdropClickRef = useRef(false);

  const total = images.length;
  const clampedIndex = total > 0 ? Math.min(Math.max(index, 0), total - 1) : 0;
  const current = images[clampedIndex];

  useEffect(() => {
    setIndex(safeInitial);
  }, [images, safeInitial]);

  useEffect(() => {
    setScale(1);
    setPan({ x: 0, y: 0 });
  }, [clampedIndex, images]);

  const zoomBy = (delta: number) => {
    setScale((prev) => {
      const next = clampScale(prev + delta);
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  const resetZoom = () => {
    setScale(1);
    setPan({ x: 0, y: 0 });
  };

  const goPrev = () => {
    if (total <= 1) return;
    setIndex((prev) => (prev - 1 + total) % total);
  };

  const goNext = () => {
    if (total <= 1) return;
    setIndex((prev) => (prev + 1) % total);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowLeft' && total > 1) {
        e.preventDefault();
        e.stopPropagation();
        setIndex((prev) => (prev - 1 + total) % total);
      } else if (e.key === 'ArrowRight' && total > 1) {
        e.preventDefault();
        e.stopPropagation();
        setIndex((prev) => (prev + 1) % total);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        zoomBy(SCALE_STEP);
      } else if (e.key === '-') {
        e.preventDefault();
        zoomBy(-SCALE_STEP);
      } else if (e.key === '0') {
        e.preventDefault();
        resetZoom();
      }
    };

    const onAndroidBack = (e: Event) => {
      e.preventDefault();
      onClose();
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('gf-android-back', onAndroidBack);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('gf-android-back', onAndroidBack);
    };
  }, [onClose, total]);

  if (!current || typeof document === 'undefined') return null;

  const btnCls =
    'flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/55 text-stone-100 transition-colors hover:bg-black/75 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer';

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={current.fileName || t.imagePreviewTitle}
      onClick={() => {
        if (suppressBackdropClickRef.current) {
          suppressBackdropClickRef.current = false;
          return;
        }
        onClose();
      }}
      onWheel={(e) => {
        e.preventDefault();
        zoomBy(e.deltaY < 0 ? SCALE_STEP : -SCALE_STEP);
      }}
      className={`fixed inset-0 z-[90] flex flex-col items-center justify-center bg-black/82 backdrop-blur-xs animate-ea-fade-in select-none ${
        compact ? 'p-2.5' : 'p-4'
      }`}
    >
      {/* Top floating toolbar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-2 ${
          compact ? 'px-2.5 pt-2.5' : 'px-4 pt-4'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2 rounded-full border border-white/15 bg-black/55 px-3 py-1 text-xs text-stone-100 backdrop-blur-sm">
          {total > 1 && (
            <span className="shrink-0 font-mono text-[11px] text-stone-300">
              {clampedIndex + 1} / {total}
            </span>
          )}
          <span className="max-w-[160px] truncate sm:max-w-[320px]">
            {current.fileName || t.imagePreviewTitle}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={scale <= MIN_SCALE}
            onClick={() => zoomBy(-SCALE_STEP)}
            title={t.imagePreviewZoomOut}
            aria-label={t.imagePreviewZoomOut}
            className={btnCls}
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          {!compact && (
            <button
              type="button"
              onClick={resetZoom}
              title={t.imagePreviewReset}
              aria-label={t.imagePreviewReset}
              className="h-8 min-w-[52px] rounded-full border border-white/15 bg-black/55 px-2.5 font-mono text-[11px] text-stone-100 transition-colors hover:bg-black/75 cursor-pointer"
            >
              {Math.round(scale * 100)}%
            </button>
          )}
          <button
            type="button"
            disabled={scale >= MAX_SCALE}
            onClick={() => zoomBy(SCALE_STEP)}
            title={t.imagePreviewZoomIn}
            aria-label={t.imagePreviewZoomIn}
            className={btnCls}
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title={t.imagePreviewClose}
            aria-label={t.imagePreviewClose}
            className={btnCls}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Multi-image navigation arrows */}
      {total > 1 && (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            title={t.imagePreviewPrev}
            aria-label={t.imagePreviewPrev}
            className={`absolute left-3 top-1/2 z-10 -translate-y-1/2 ${btnCls}`}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            title={t.imagePreviewNext}
            aria-label={t.imagePreviewNext}
            className={`absolute right-3 top-1/2 z-10 -translate-y-1/2 ${btnCls}`}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </>
      )}

      {/* Image stage */}
      <img
        src={current.dataUrl}
        alt={current.fileName || ''}
        draggable={false}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (scale !== 1) {
            resetZoom();
          } else {
            setScale(2);
          }
        }}
        onPointerDown={(e) => {
          if (scale <= 1) return;
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          dragRef.current = {
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            originX: pan.x,
            originY: pan.y,
            moved: false,
          };
          setDragging(true);
        }}
        onPointerMove={(e) => {
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== e.pointerId) return;
          const dx = e.clientX - drag.startX;
          const dy = e.clientY - drag.startY;
          if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
            drag.moved = true;
          }
          setPan({ x: drag.originX + dx, y: drag.originY + dy });
        }}
        onPointerUp={(e) => {
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== e.pointerId) return;
          if (drag.moved) {
            suppressBackdropClickRef.current = true;
            window.setTimeout(() => {
              suppressBackdropClickRef.current = false;
            }, 0);
          }
          dragRef.current = null;
          setDragging(false);
        }}
        onPointerCancel={() => {
          dragRef.current = null;
          setDragging(false);
        }}
        style={{
          transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale})`,
          transition: dragging ? 'none' : 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        className={`max-h-[86vh] max-w-[92vw] rounded-2xl object-contain shadow-2xl touch-none ${
          scale > 1 ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
        }`}
      />
    </div>
  );

  return createPortal(modal, document.body);
}
