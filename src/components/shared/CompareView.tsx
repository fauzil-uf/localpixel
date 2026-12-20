import { ArrowLeftRight, ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatBytes } from '../../lib/format';
import { renderPdfPageToCanvas } from '../../lib/pdfRender';

interface ImageCompareProps {
  originalUrl: string;
  resultUrl: string;
  originalSize: number;
  resultSize: number;
  title: string;
  onClose: () => void;
}

export function ImageCompareView({
  originalUrl,
  resultUrl,
  originalSize,
  resultSize,
  title,
  onClose,
}: ImageCompareProps) {
  const { t, i18n } = useTranslation();
  const [pos, setPos] = useState(50);
  const [zoom, setZoom] = useState<'fit' | '100'>('fit');
  const containerRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  const updateFromClientX = (clientX: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setPos(Math.min(100, Math.max(0, pct)));
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!draggingRef.current) return;
      updateFromClientX(e.clientX);
    };
    const onUp = () => {
      draggingRef.current = false;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  const handleSliderKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 2;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setPos((p) => Math.max(0, p - step));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setPos((p) => Math.min(100, p + step));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setPos(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setPos(100);
    }
  };

  return (
    <section
      aria-label={`Compare ${title}`}
      className="studio-card rounded-[var(--radius-lg)] p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-display truncate text-sm font-semibold text-text">
            {t('common.compare')}: {title}
          </h2>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => (z === 'fit' ? '100' : 'fit'))}
            className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-sm)] border border-border-strong px-2.5 text-xs font-medium text-text hover:bg-surface-2"
          >
            {zoom === 'fit' ? (
              <>
                <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('common.actualSize')}</span>
              </>
            ) : (
              <>
                <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('common.fit')}</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] text-text-muted hover:bg-surface-2 hover:text-text"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        className={`relative overflow-auto rounded-[var(--radius-sm)] border border-border checkerboard-bg ${
          zoom === '100' ? 'max-h-[540px]' : ''
        }`}
      >
        <div
          ref={containerRef}
          onPointerDown={(e) => {
            draggingRef.current = true;
            updateFromClientX(e.clientX);
          }}
          className={`relative select-none touch-none ${
            zoom === 'fit' ? 'mx-auto max-h-[480px] w-full' : 'inline-block min-w-full'
          }`}
        >
          {/* Result image (right side / base) */}
          <img
            src={resultUrl}
            alt={t('common.result')}
            draggable={false}
            className={
              zoom === 'fit'
                ? 'block max-h-[480px] w-full object-contain'
                : 'block max-w-none'
            }
          />

          {/* Original image clipped to left side */}
          <div
            className="pointer-events-none absolute inset-0 overflow-hidden"
            style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}
          >
            <img
              src={originalUrl}
              alt={t('common.original')}
              draggable={false}
              className={
                zoom === 'fit'
                  ? 'block h-full w-full object-contain'
                  : 'block max-w-none'
              }
            />
          </div>

          {/* Corner labels */}
          <span className="tabular-nums pointer-events-none absolute top-3 left-3 rounded-full bg-black/70 px-2.5 py-1 text-xs font-medium text-white">
            {t('common.original')} · {formatBytes(originalSize, i18n.language)}
          </span>
          <span className="tabular-nums pointer-events-none absolute top-3 right-3 rounded-full bg-black/70 px-2.5 py-1 text-xs font-medium text-white">
            {t('common.result')} · {formatBytes(resultSize, i18n.language)}
          </span>

          {/* Draggable divider */}
          <div
            role="slider"
            tabIndex={0}
            aria-label="Comparison position"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(pos)}
            aria-valuetext={`Showing ${Math.round(pos)}% original`}
            onKeyDown={handleSliderKey}
            className="absolute inset-y-0 z-10 w-11 -translate-x-1/2 cursor-ew-resize"
            style={{ left: `${pos}%` }}
          >
            <div className="mx-auto h-full w-0.5 bg-white shadow-[0_0_4px_rgba(0,0,0,0.6)]" />
            <div className="absolute top-1/2 left-1/2 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-primary bg-surface text-primary shadow-overlay">
              <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

interface PdfCompareProps {
  originalFile: File;
  resultBlob: Blob;
  title: string;
  pageCount: number;
  onClose: () => void;
}

export function PdfCompareView({
  originalFile,
  resultBlob,
  title,
  pageCount,
  onClose,
}: PdfCompareProps) {
  const { t, i18n } = useTranslation();
  const [page, setPage] = useState(1);
  const [mobileTab, setMobileTab] = useState<'original' | 'result'>('result');
  const [rendering, setRendering] = useState(false);
  const origCanvasRef = useRef<HTMLCanvasElement>(null);
  const resCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    setRendering(true);

    (async () => {
      try {
        const [origBuf, resBuf] = await Promise.all([
          originalFile.arrayBuffer(),
          resultBlob.arrayBuffer(),
        ]);
        if (cancelled) return;
        await Promise.all([
          origCanvasRef.current
            ? renderPdfPageToCanvas(origBuf, page, origCanvasRef.current, 1.15)
            : Promise.resolve(),
          resCanvasRef.current
            ? renderPdfPageToCanvas(resBuf, page, resCanvasRef.current, 1.15)
            : Promise.resolve(),
        ]);
      } catch {
        // ignore render error on close
      } finally {
        if (!cancelled) setRendering(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [originalFile, resultBlob, page]);

  return (
    <section
      aria-label={`Compare PDF ${title}`}
      className="studio-card rounded-[var(--radius-lg)] p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display truncate text-sm font-semibold text-text">
          {t('common.compare')}: {title}
        </h2>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-border bg-surface-2 px-1 py-0.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Previous page"
              className="inline-flex h-8 w-8 items-center justify-center rounded text-text disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="tabular-nums px-2 text-xs font-medium text-text">
              {t('compressPdf.pageOf', { current: page, total: Math.max(1, pageCount) })}
            </span>
            <button
              type="button"
              disabled={page >= pageCount}
              onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
              aria-label="Next page"
              className="inline-flex h-8 w-8 items-center justify-center rounded text-text disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] text-text-muted hover:bg-surface-2 hover:text-text"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Mobile tabs */}
      <div className="mb-3 grid grid-cols-2 gap-1 rounded-[var(--radius-sm)] bg-surface-2 p-1 md:hidden">
        <button
          type="button"
          onClick={() => setMobileTab('original')}
          className={`h-9 rounded-[6px] text-xs font-medium ${
            mobileTab === 'original' ? 'bg-surface text-text border border-border-strong' : 'text-text-muted'
          }`}
        >
          {t('common.original')} ({formatBytes(originalFile.size, i18n.language)})
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('result')}
          className={`h-9 rounded-[6px] text-xs font-medium ${
            mobileTab === 'result' ? 'bg-surface text-text border border-border-strong' : 'text-text-muted'
          }`}
        >
          {t('common.result')} ({formatBytes(resultBlob.size, i18n.language)})
        </button>
      </div>

      <div className={`grid grid-cols-1 gap-3 md:grid-cols-2 ${rendering ? 'opacity-60' : ''}`}>
        <div className={mobileTab === 'original' ? 'block' : 'hidden md:block'}>
          <div className="mb-1.5 flex items-center justify-between text-xs text-text-muted">
            <span className="font-medium text-text">{t('common.original')}</span>
            <span className="font-mono-num">{formatBytes(originalFile.size, i18n.language)}</span>
          </div>
          <div className="overflow-hidden rounded-[var(--radius-sm)] border border-border bg-surface-2 p-2">
            <canvas ref={origCanvasRef} className="mx-auto block h-auto max-h-[520px] max-w-full" />
          </div>
        </div>

        <div className={mobileTab === 'result' ? 'block' : 'hidden md:block'}>
          <div className="mb-1.5 flex items-center justify-between text-xs text-text-muted">
            <span className="font-medium text-text">{t('common.result')}</span>
            <span className="font-mono-num">{formatBytes(resultBlob.size, i18n.language)}</span>
          </div>
          <div className="overflow-hidden rounded-[var(--radius-sm)] border border-border bg-surface-2 p-2">
            <canvas ref={resCanvasRef} className="mx-auto block h-auto max-h-[520px] max-w-full" />
          </div>
        </div>
      </div>
    </section>
  );
}
