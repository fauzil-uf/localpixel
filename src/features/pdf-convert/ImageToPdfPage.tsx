import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  CloudUpload,
  Download,
  GripVertical,
  RotateCcw,
  RotateCw,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Dropzone } from '../../components/shared/Dropzone';
import {
  QuickTargetControl,
  targetConfigToBytes,
  type TargetSizeConfig,
} from '../../components/shared/QuickTargetControl';
import { ToolLayout } from '../../components/shared/ToolLayout';
import { Button } from '../../components/ui/Button';
import { FileNameInput } from '../../components/ui/FileNameInput';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { Select } from '../../components/ui/Select';
import { triggerBlobDownload } from '../../lib/download';
import { probeImageDimensions, validateFiles } from '../../lib/fileValidation';
import {
  formatBytes,
  formatSavingsPercent,
  middleTruncate,
  resolveCustomFileName,
} from '../../lib/format';
import {
  buildImagesPdf,
  clampCustomMm,
  MAX_CUSTOM_MM,
  MIN_CUSTOM_MM,
  normalizeRotation,
  type ImageToPdfResult,
  type MarginOption,
  type OrientationOption,
  type PageSizeOption,
  type PdfSizeMode,
  type RotationDegrees,
} from '../../lib/imageToPdfEngine';
import { generateSampleDocumentImages } from '../../lib/sampleGenerator';
import { useAppStore } from '../../store/appStore';
import { useAuthStore } from '../../store/authStore';

interface ImagePageItem {
  id: string;
  file: File;
  url: string;
  width: number;
  height: number;
  rotation: RotationDegrees;
}

export function ImageToPdfPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const customWId = useId();
  const customHId = useId();

  const consumePendingFiles = useAppStore((s) => s.consumePendingFiles);
  const setPendingFiles = useAppStore((s) => s.setPendingFiles);
  const pushToast = useAppStore((s) => s.pushToast);
  const recordHistory = useAuthStore((s) => s.syncRecordHistory);
  const requestSaveToLibrary = useAuthStore((s) => s.requestSaveToLibrary);

  const [items, setItems] = useState<ImagePageItem[]>([]);
  const [pageSize, setPageSize] = useState<PageSizeOption>('a4');
  const [customWidthMm, setCustomWidthMm] = useState(215);
  const [customHeightMm, setCustomHeightMm] = useState(330);
  const [customWidthDraft, setCustomWidthDraft] = useState('215');
  const [customHeightDraft, setCustomHeightDraft] = useState('330');
  const [margin, setMargin] = useState<MarginOption>('small');
  const [orientation, setOrientation] = useState<OrientationOption>('auto');
  const [sizeMode, setSizeMode] = useState<PdfSizeMode>('original');
  const [targetCfg, setTargetCfg] = useState<TargetSizeConfig>({
    enabled: true,
    value: 500,
    unit: 'KB',
  });
  const [customFileName, setCustomFileName] = useState('');

  const [building, setBuilding] = useState(false);
  const [sampleLoading, setSampleLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<ImageToPdfResult | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const pdfFileName = resolveCustomFileName(customFileName, 'localpixel-images.pdf', 'pdf');

  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const addFiles = useCallback(
    async (incoming: File[]) => {
      const { valid, rejected, truncatedByBatchLimit } = await validateFiles(
        incoming,
        'image',
        itemsRef.current.length,
      );
      if (truncatedByBatchLimit) {
        pushToast({ message: t('errors.TOO_MANY_FILES'), variant: 'warning' });
      }
      if (rejected.length > 0 && valid.length === 0) {
        pushToast({ message: t('errors.FILE_TYPE'), variant: 'error' });
        return;
      }

      const added: ImagePageItem[] = await Promise.all(
        valid.map(async ({ file }) => {
          const dims = await probeImageDimensions(file);
          return {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            file,
            url: URL.createObjectURL(file),
            width: dims?.width ?? 0,
            height: dims?.height ?? 0,
            rotation: 0,
          };
        }),
      );
      setItems((prev) => [...prev, ...added]);
      setResult(null);
    },
    [pushToast, t],
  );

  useEffect(() => {
    const handoff = consumePendingFiles();
    if (handoff.length > 0) void addFiles(handoff);
  }, [addFiles, consumePendingFiles]);

  useEffect(() => {
    return () => {
      itemsRef.current.forEach((item) => URL.revokeObjectURL(item.url));
    };
  }, []);

  const moveItem = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    setItems((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(from, 1);
      copy.splice(to, 0, moved);
      return copy;
    });
    setResult(null);
  };

  const rotateItem = (id: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, rotation: normalizeRotation(item.rotation + 90) } : item,
      ),
    );
    setResult(null);
  };

  const commitCustomWidth = () => {
    const parsed = Number(customWidthDraft.replace(',', '.'));
    const next = clampCustomMm(parsed, customWidthMm);
    setCustomWidthMm(next);
    setCustomWidthDraft(String(next));
    setResult(null);
  };

  const commitCustomHeight = () => {
    const parsed = Number(customHeightDraft.replace(',', '.'));
    const next = clampCustomMm(parsed, customHeightMm);
    setCustomHeightMm(next);
    setCustomHeightDraft(String(next));
    setResult(null);
  };

  const handleStartOver = () => {
    items.forEach((item) => URL.revokeObjectURL(item.url));
    setItems([]);
    setResult(null);
    setCustomFileName('');
  };

  const handleBuildPdf = async () => {
    if (items.length === 0) return;
    setBuilding(true);
    setProgress(5);
    setResult(null);

    try {
      const targetBytes = sizeMode === 'target' ? targetConfigToBytes(targetCfg) : undefined;
      const built = await buildImagesPdf(
        items.map((item) => ({ file: item.file, rotation: item.rotation })),
        {
          pageSize,
          margin,
          orientation,
          customWidthMm,
          customHeightMm,
          sizeMode,
          targetBytes,
          onProgress: setProgress,
        },
      );
      setResult(built);
      setProgress(100);

      recordHistory([
        {
          tool: 'image_to_pdf',
          fileLabel: `${pdfFileName} (${built.pageCount} pages)`,
          bytesBefore: built.bytesBefore,
          bytesAfter: built.bytesAfter,
        },
      ]);
    } catch {
      pushToast({ message: t('errors.UNKNOWN'), variant: 'error' });
    } finally {
      setBuilding(false);
    }
  };

  const handleChainToCompress = () => {
    if (!result) return;
    const pdfFile = new File([result.blob], pdfFileName, { type: 'application/pdf' });
    setPendingFiles([pdfFile]);
    navigate('/compress-pdf');
  };

  const totalInputBytes = items.reduce((sum, item) => sum + item.file.size, 0);
  const targetAlreadySmaller =
    sizeMode === 'target' &&
    items.length > 0 &&
    targetConfigToBytes(targetCfg) >= totalInputBytes;

  const actionButton = (
    <Button
      variant="primary"
      size="lg"
      fullWidth
      loading={building}
      disabled={items.length === 0 || building}
      onClick={() => void handleBuildPdf()}
    >
      {building
        ? sizeMode === 'target'
          ? t('imageToPdf.optimizingTarget', { percent: progress })
          : t('imageToPdf.creating', { percent: progress })
        : items.length === 0
          ? t('common.chooseToStart')
          : t('imageToPdf.action', { count: items.length })}
    </Button>
  );

  return (
    <ToolLayout
      title={t('tools.imageToPdf.name')}
      subtitle={t('imageToPdf.subtitle')}
      mobileSummary={items.length > 0 ? `${items.length} image(s)` : undefined}
      actionButton={actionButton}
      left={
        <>
          {result && (
            <section className="rounded-[var(--radius-md)] border border-primary/40 bg-primary-tint/50 p-5">
              <div className="flex flex-wrap items-center gap-2">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                <h2 className="text-xl font-semibold text-text">
                  {pdfFileName} ·{' '}
                  <span className="tabular-nums">{formatBytes(result.bytesAfter, i18n.language)}</span>
                </h2>
                {result.losslessUsed ? (
                  <span className="inline-flex items-center rounded-full border border-primary/30 bg-surface px-2.5 py-0.5 text-xs font-medium text-primary">
                    {t('imageToPdf.losslessBadge')}
                  </span>
                ) : (
                  <span className="tabular-nums inline-flex items-center rounded-full border border-primary/30 bg-surface px-2.5 py-0.5 text-xs font-semibold text-primary">
                    {formatBytes(result.bytesBefore, i18n.language)} →{' '}
                    {formatBytes(result.bytesAfter, i18n.language)} (
                    {formatSavingsPercent(result.bytesBefore, result.bytesAfter)}%)
                  </span>
                )}
              </div>

              <p className="mt-1 text-sm text-text-muted">
                {t('compressPdf.pagesCount', { count: result.pageCount })}
              </p>

              {sizeMode === 'target' && result.losslessUsed && result.targetMet && (
                <p className="mt-2 text-xs font-medium text-primary">
                  {t('imageToPdf.alreadyUnderTarget')}
                </p>
              )}

              {result.targetUnreachable && (
                <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-warning">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{t('imageToPdf.targetUnreachable')}</span>
                </p>
              )}

              <div className="mt-4 flex flex-wrap gap-2.5">
                <Button
                  variant="primary"
                  icon={<Download className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => triggerBlobDownload(result.blob, pdfFileName)}
                >
                  {t('imageToPdf.downloadPdf')}
                </Button>
                <Button
                  variant="secondary"
                  icon={<CloudUpload className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => requestSaveToLibrary(result.blob, pdfFileName)}
                >
                  {t('account.saveToLibrary')}
                </Button>
                <Button
                  variant="secondary"
                  icon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                  onClick={handleChainToCompress}
                >
                  {t('common.chainToCompressPdf')}
                </Button>
                <Button
                  variant="ghost"
                  icon={<RotateCcw className="h-4 w-4" aria-hidden="true" />}
                  onClick={handleStartOver}
                >
                  {t('imageToPdf.startOver')}
                </Button>
              </div>
            </section>
          )}

          <Dropzone
            accept="image/jpeg,image/png,image/webp,image/avif"
            acceptedMimePrefixes={['image/']}
            helperText={t('common.imageLimitHint')}
            compact={items.length > 0}
            disabled={building}
            sampleLabel={t('imageToPdf.trySampleDoc')}
            sampleLoading={sampleLoading}
            onTrySample={async () => {
              setSampleLoading(true);
              try {
                const samplePages = await generateSampleDocumentImages();
                await addFiles(samplePages);
              } finally {
                setSampleLoading(false);
              }
            }}
            onFiles={(f) => void addFiles(f)}
          />

          {items.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs text-text-muted">{t('imageToPdf.reorderHint')}</p>
              {items.map((item, idx) => {
                const swapped = item.rotation === 90 || item.rotation === 270;
                const displayW = swapped ? item.height : item.width;
                const displayH = swapped ? item.width : item.height;
                return (
                  <div
                    key={item.id}
                    draggable
                    onDragStart={() => setDragIndex(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIndex !== null) moveItem(dragIndex, idx);
                      setDragIndex(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.altKey && e.key === 'ArrowUp') {
                        e.preventDefault();
                        moveItem(idx, idx - 1);
                      } else if (e.altKey && e.key === 'ArrowDown') {
                        e.preventDefault();
                        moveItem(idx, idx + 1);
                      }
                    }}
                    tabIndex={0}
                    className="flex items-center gap-3 rounded-[var(--radius-md)] border border-border bg-surface p-3"
                  >
                    <GripVertical className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
                    <span className="tabular-nums w-6 text-center text-xs font-semibold text-text-muted">
                      {idx + 1}
                    </span>
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-sm)] border border-border bg-surface-2">
                      <img
                        src={item.url}
                        alt={item.file.name}
                        style={{ transform: `rotate(${item.rotation}deg)` }}
                        className="max-h-full max-w-full object-contain transition-transform duration-150"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-text" title={item.file.name}>
                        {middleTruncate(item.file.name, 36)}
                      </p>
                      <p className="tabular-nums flex flex-wrap items-center gap-1.5 text-xs text-text-muted">
                        <span>{formatBytes(item.file.size, i18n.language)}</span>
                        {displayW > 0 && (
                          <span>
                            · {displayW} × {displayH}
                          </span>
                        )}
                        {item.rotation !== 0 && (
                          <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] font-semibold text-primary">
                            {item.rotation}°
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={building}
                        onClick={() => rotateItem(item.id)}
                        title={t('imageToPdf.rotate')}
                        aria-label={`${t('imageToPdf.rotate')} ${item.file.name}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] border border-border text-text disabled:opacity-35 hover:bg-surface-2"
                      >
                        <RotateCw className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={building || idx === 0}
                        onClick={() => moveItem(idx, idx - 1)}
                        aria-label={`${t('imageToPdf.moveUp')} ${item.file.name}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] border border-border text-text disabled:opacity-35 hover:bg-surface-2"
                      >
                        <ArrowUp className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={building || idx === items.length - 1}
                        onClick={() => moveItem(idx, idx + 1)}
                        aria-label={`${t('imageToPdf.moveDown')} ${item.file.name}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] border border-border text-text disabled:opacity-35 hover:bg-surface-2"
                      >
                        <ArrowDown className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={building}
                        onClick={() => {
                          URL.revokeObjectURL(item.url);
                          setItems((prev) => prev.filter((it) => it.id !== item.id));
                          setResult(null);
                        }}
                        aria-label={`${t('common.remove')} ${item.file.name}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] text-text-muted disabled:opacity-35 hover:bg-danger-bg hover:text-danger"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      }
      settings={
        <>
          <Select<PageSizeOption>
            label={t('imageToPdf.pageSize')}
            value={pageSize}
            disabled={building}
            options={[
              { value: 'a4', label: 'A4 (210 × 297 mm)' },
              { value: 'f4', label: t('imageToPdf.pageSizeF4') },
              { value: 'letter', label: 'Letter (8.5 × 11 in)' },
              { value: 'fit', label: t('imageToPdf.fitToImage') },
              { value: 'custom', label: t('imageToPdf.pageSizeCustom') },
            ]}
            onChange={(next) => {
              setPageSize(next);
              setResult(null);
            }}
          />

          {pageSize === 'custom' && (
            <div className="space-y-2 rounded-[var(--radius-md)] border border-border bg-surface-2/70 p-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor={customWId} className="block text-xs font-semibold text-text-muted">
                    {t('imageToPdf.customWidthMm')}
                  </label>
                  <input
                    id={customWId}
                    type="number"
                    min={MIN_CUSTOM_MM}
                    max={MAX_CUSTOM_MM}
                    step="1"
                    value={customWidthDraft}
                    disabled={building}
                    onChange={(e) => setCustomWidthDraft(e.target.value)}
                    onBlur={commitCustomWidth}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitCustomWidth();
                    }}
                    className="font-mono-num h-9 w-full rounded-[var(--radius-sm)] border border-border-strong bg-surface px-2.5 text-sm font-semibold text-text disabled:opacity-50"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor={customHId} className="block text-xs font-semibold text-text-muted">
                    {t('imageToPdf.customHeightMm')}
                  </label>
                  <input
                    id={customHId}
                    type="number"
                    min={MIN_CUSTOM_MM}
                    max={MAX_CUSTOM_MM}
                    step="1"
                    value={customHeightDraft}
                    disabled={building}
                    onChange={(e) => setCustomHeightDraft(e.target.value)}
                    onBlur={commitCustomHeight}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitCustomHeight();
                    }}
                    className="font-mono-num h-9 w-full rounded-[var(--radius-sm)] border border-border-strong bg-surface px-2.5 text-sm font-semibold text-text disabled:opacity-50"
                  />
                </div>
              </div>
              <p className="text-[11px] leading-relaxed text-text-muted">
                {t('imageToPdf.customSizeHint')}
              </p>
            </div>
          )}

          <Select<MarginOption>
            label={t('imageToPdf.margin')}
            value={margin}
            disabled={building}
            options={[
              { value: 'none', label: t('imageToPdf.marginNone') },
              { value: 'small', label: t('imageToPdf.marginSmall') },
              { value: 'medium', label: t('imageToPdf.marginMedium') },
            ]}
            onChange={(next) => {
              setMargin(next);
              setResult(null);
            }}
          />

          {pageSize !== 'fit' && pageSize !== 'custom' && (
            <Select<OrientationOption>
              label={t('imageToPdf.orientation')}
              value={orientation}
              disabled={building}
              options={[
                { value: 'auto', label: t('imageToPdf.orientationAuto') },
                { value: 'portrait', label: t('imageToPdf.orientationPortrait') },
                { value: 'landscape', label: t('imageToPdf.orientationLandscape') },
              ]}
              onChange={(next) => {
                setOrientation(next);
                setResult(null);
              }}
            />
          )}

          <SegmentedControl<PdfSizeMode>
            label={t('imageToPdf.qualityAndSize')}
            value={sizeMode}
            disabled={building}
            options={[
              { value: 'original', label: t('imageToPdf.modeOriginal') },
              { value: 'target', label: t('imageToPdf.modeTarget') },
            ]}
            onChange={(next) => {
              setSizeMode(next);
              setResult(null);
            }}
          />

          {sizeMode === 'original' ? (
            <p className="text-xs leading-relaxed text-text-muted">
              {t('imageToPdf.originalQualityHint')}
            </p>
          ) : (
            <QuickTargetControl
              value={targetCfg}
              disabled={building}
              alreadySmallerWarning={targetAlreadySmaller}
              onChange={(next) => {
                setTargetCfg(next);
                setResult(null);
              }}
            />
          )}

          <FileNameInput
            label={t('common.outputFileName')}
            value={customFileName}
            placeholder="localpixel-images"
            extension="pdf"
            helper={t('common.outputFileNameHelper')}
            disabled={building}
            onChange={setCustomFileName}
          />
        </>
      }
    />
  );
}
