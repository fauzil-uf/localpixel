import { Plus, Sparkles, Upload } from 'lucide-react';
import { useEffect, useId, useRef, useState, type DragEvent } from 'react';
import { useTranslation } from 'react-i18next';

interface DropzoneProps {
  accept: string;
  acceptedMimePrefixes?: string[];
  helperText: string;
  title?: string;
  formats?: string[];
  compact?: boolean;
  disabled?: boolean;
  multiple?: boolean;
  sampleLabel?: string;
  sampleLoading?: boolean;
  onTrySample?: () => void;
  onFiles: (files: File[]) => void;
}

function StudioFileGraphic() {
  return (
    <div className="relative mx-auto flex h-16 w-28 items-center justify-center" aria-hidden="true">
      {/* Left tilted PDF card */}
      <div
        className="absolute left-1.5 flex h-12 w-10 -rotate-12 flex-col items-center justify-center rounded-[9px] border border-border-strong bg-surface shadow-sm transition-transform duration-200 group-hover:-translate-x-1 group-hover:-rotate-15"
      >
        <span
          className="font-mono-num rounded px-1 py-0.5 text-[9px] font-bold"
          style={{ backgroundColor: 'var(--accent-pdf-bg)', color: 'var(--accent-pdf)' }}
        >
          PDF
        </span>
        <span className="mt-1 h-0.5 w-5 rounded bg-border-strong" />
        <span className="mt-1 h-0.5 w-4 rounded bg-border" />
      </div>

      {/* Right tilted IMG card */}
      <div
        className="absolute right-1.5 flex h-12 w-10 rotate-12 flex-col items-center justify-center rounded-[9px] border border-border-strong bg-surface shadow-sm transition-transform duration-200 group-hover:translate-x-1 group-hover:rotate-15"
      >
        <span
          className="font-mono-num rounded px-1 py-0.5 text-[9px] font-bold"
          style={{ backgroundColor: 'var(--accent-img-bg)', color: 'var(--accent-img)' }}
        >
          IMG
        </span>
        <span className="mt-1 h-0.5 w-5 rounded bg-border-strong" />
        <span className="mt-1 h-0.5 w-4 rounded bg-border" />
      </div>

      {/* Center elevated upload badge */}
      <div className="relative z-10 flex h-12 w-12 items-center justify-center rounded-[14px] border border-primary/40 bg-primary text-on-primary shadow-overlay transition-transform duration-200 group-hover:scale-105">
        <Upload className="h-5 w-5" />
      </div>
    </div>
  );
}

export function Dropzone({
  accept,
  acceptedMimePrefixes,
  helperText,
  title,
  formats,
  compact = false,
  disabled = false,
  multiple = true,
  sampleLabel,
  sampleLoading = false,
  onTrySample,
  onFiles,
}: DropzoneProps) {
  const { t } = useTranslation();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragState, setDragState] = useState<'idle' | 'over' | 'unsupported'>('idle');
  const [windowDrag, setWindowDrag] = useState(false);
  const dragDepthRef = useRef(0);

  const checkSupportedDrag = (e: DragEvent | globalThis.DragEvent): boolean => {
    if (!acceptedMimePrefixes || acceptedMimePrefixes.length === 0) return true;
    const items = e.dataTransfer?.items;
    if (!items || items.length === 0) return true;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind !== 'file') continue;
      if (!item.type) return true;
      if (acceptedMimePrefixes.some((p) => item.type.startsWith(p))) return true;
    }
    return false;
  };

  useEffect(() => {
    if (disabled) return;

    const handlePaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      const files: File[] = [];
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const file = items[i].getAsFile();
        if (file) files.push(file);
      }
      if (files.length > 0) {
        e.preventDefault();
        onFiles(multiple ? files : [files[0]]);
      }
    };

    const onWindowDragEnter = (e: globalThis.DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      dragDepthRef.current++;
      setWindowDrag(true);
    };

    const onWindowDragLeave = () => {
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) {
        setWindowDrag(false);
        setDragState('idle');
      }
    };

    const onWindowDragOver = (e: globalThis.DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
    };

    const onWindowDrop = (e: globalThis.DragEvent) => {
      dragDepthRef.current = 0;
      setWindowDrag(false);
      setDragState('idle');
      if (!e.dataTransfer?.files || e.dataTransfer.files.length === 0) return;
      e.preventDefault();
      const dropped = Array.from(e.dataTransfer.files);
      onFiles(multiple ? dropped : [dropped[0]]);
    };

    window.addEventListener('paste', handlePaste);
    window.addEventListener('dragenter', onWindowDragEnter);
    window.addEventListener('dragleave', onWindowDragLeave);
    window.addEventListener('dragover', onWindowDragOver);
    window.addEventListener('drop', onWindowDrop);

    return () => {
      window.removeEventListener('paste', handlePaste);
      window.removeEventListener('dragenter', onWindowDragEnter);
      window.removeEventListener('dragleave', onWindowDragLeave);
      window.removeEventListener('dragover', onWindowDragOver);
      window.removeEventListener('drop', onWindowDrop);
    };
  }, [disabled, multiple, onFiles]);

  const handleDragOver = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    if (disabled) return;
    setDragState(checkSupportedDrag(e) ? 'over' : 'unsupported');
  };

  const handleDragLeave = () => setDragState('idle');

  const handleDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setWindowDrag(false);
    setDragState('idle');
    if (disabled) return;
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      onFiles(multiple ? files : [files[0]]);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length > 0) {
      onFiles(multiple ? files : [files[0]]);
    }
    e.target.value = '';
  };

  const stateClass =
    dragState === 'unsupported'
      ? 'border-danger bg-danger-bg/40'
      : dragState === 'over'
        ? 'border-primary bg-primary-tint'
        : 'border-border-strong hover:border-primary/70';

  const defaultFormats =
    formats ??
    (accept.includes('pdf') && accept.includes('image')
      ? ['PDF', 'JPG', 'PNG', 'WebP', 'AVIF']
      : accept.includes('pdf')
        ? ['PDF']
        : ['JPG', 'PNG', 'WebP', 'AVIF']);

  return (
    <>
      {windowDrag && !disabled && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-4 z-50 flex items-center justify-center rounded-[var(--radius-lg)] border-2 border-dashed border-primary bg-bg/85 backdrop-blur-xs"
        >
          <div className="studio-card rounded-[var(--radius-md)] border-primary px-7 py-5 text-center shadow-overlay">
            <Upload className="mx-auto h-7 w-7 text-primary" />
            <p className="mt-2 font-display text-base font-semibold text-text">
              {t('common.releaseToAdd')}
            </p>
          </div>
        </div>
      )}

      <div className="space-y-2.5">
        <label
          htmlFor={inputId}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`group relative block cursor-pointer overflow-hidden rounded-[var(--radius-lg)] border transition-all duration-[var(--dur-fast)] ease-[var(--ease)] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus ${
            compact ? 'studio-card' : 'studio-artboard'
          } ${stateClass} ${disabled ? 'pointer-events-none opacity-50' : ''} ${
            compact
              ? 'flex min-h-[66px] items-center justify-between gap-4 px-4 py-3'
              : 'flex min-h-[220px] flex-col items-center justify-center px-6 py-7 text-center sm:min-h-[246px]'
          }`}
        >
          <input
            ref={inputRef}
            id={inputId}
            type="file"
            accept={accept}
            multiple={multiple}
            disabled={disabled}
            onChange={handleChange}
            className="sr-only"
          />

          {!compact && (
            <>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-3.5 left-3.5 h-3.5 w-3.5 rounded-tl-[4px] border-t-2 border-l-2 border-border-strong transition-colors group-hover:border-primary"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-3.5 right-3.5 h-3.5 w-3.5 rounded-tr-[4px] border-t-2 border-r-2 border-border-strong transition-colors group-hover:border-primary"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-3.5 left-3.5 h-3.5 w-3.5 rounded-bl-[4px] border-b-2 border-l-2 border-border-strong transition-colors group-hover:border-primary"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-3.5 bottom-3.5 h-3.5 w-3.5 rounded-br-[4px] border-r-2 border-b-2 border-border-strong transition-colors group-hover:border-primary"
              />
            </>
          )}

          {compact ? (
            <>
              <div className="flex min-w-0 items-center gap-3">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-primary-tint text-primary">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 text-left">
                  <p className="truncate text-sm font-semibold text-text">
                    {dragState === 'over' ? t('common.releaseToAdd') : t('common.addMoreFiles')}
                  </p>
                  <p className="truncate text-xs text-text-muted">{helperText}</p>
                </div>
              </div>
              <span className="inline-flex h-9 shrink-0 items-center rounded-[var(--radius-sm)] border border-border-strong bg-surface-2 px-3.5 text-xs font-semibold text-text transition-colors group-hover:border-primary group-hover:bg-primary group-hover:text-on-primary">
                {t('home.chooseFiles')}
              </span>
            </>
          ) : (
            <>
              <StudioFileGraphic />

              <p className="mt-3 font-display text-lg font-semibold tracking-tight text-text">
                {dragState === 'unsupported'
                  ? t('common.unsupportedDrag')
                  : dragState === 'over'
                    ? t('common.releaseToAdd')
                    : (title ?? t('common.dropFiles'))}
              </p>

              <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2.5">
                <span className="inline-flex h-10 items-center rounded-[var(--radius-sm)] bg-primary px-4.5 text-sm font-semibold text-on-primary shadow-xs transition-colors group-hover:bg-primary-hover">
                  {t('home.chooseFiles')}
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs text-text-muted">
                  <span>or paste</span>
                  <kbd className="kbd-cap">Ctrl+V</kbd>
                </span>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
                {defaultFormats.map((fmt) => (
                  <span
                    key={fmt}
                    className="font-mono-num rounded-md border border-border bg-surface-2/90 px-2 py-0.5 text-[11px] font-medium text-text-muted"
                  >
                    {fmt}
                  </span>
                ))}
              </div>

              <p className="mt-2 text-xs text-text-muted">{helperText}</p>
            </>
          )}
        </label>

        {!compact && onTrySample && sampleLabel && (
          <div className="flex justify-center">
            <button
              type="button"
              disabled={disabled || sampleLoading}
              onClick={onTrySample}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-strong bg-surface px-4 text-xs font-semibold text-text shadow-xs transition-colors hover:border-primary hover:text-primary disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>{sampleLoading ? 'Generating sample...' : sampleLabel}</span>
            </button>
          </div>
        )}
      </div>
    </>
  );
}
