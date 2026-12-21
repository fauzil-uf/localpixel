import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { ImageCompareView } from '../../components/shared/CompareView';
import { Dropzone } from '../../components/shared/Dropzone';
import { FileRow, type FileJobItem } from '../../components/shared/FileRow';
import { PresetBar } from '../../components/shared/PresetBar';
import { PresetCards, type CompressionPreset } from '../../components/shared/PresetCards';
import {
  QuickTargetControl,
  targetConfigToBytes,
  type TargetSizeConfig,
} from '../../components/shared/QuickTargetControl';
import { ResultSummary } from '../../components/shared/ResultSummary';
import { ToolLayout } from '../../components/shared/ToolLayout';
import { Button } from '../../components/ui/Button';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { Select } from '../../components/ui/Select';
import { Slider } from '../../components/ui/Slider';
import { Switch } from '../../components/ui/Switch';
import { downloadAsZip, triggerBlobDownload } from '../../lib/download';
import {
  kindToExt,
  probeImageDimensions,
  validateFiles,
  type DetectedFileKind,
} from '../../lib/fileValidation';
import { buildOutputFileName, formatBytes } from '../../lib/format';
import { runImageWorkerJob, type ActiveImageJob } from '../../lib/imageWorkerClient';
import { generateSamplePhotoFile } from '../../lib/sampleGenerator';
import { useAppStore } from '../../store/appStore';
import { useAuthStore } from '../../store/authStore';
import type { ImageFormat } from '../../workers/image.types';

interface ImageJobRow extends FileJobItem {
  kind: ImageFormat;
  width: number;
  height: number;
  originalUrl: string;
}

type CompressMode = 'preset' | 'target' | 'manual';

export function CompressImagePage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const consumePendingFiles = useAppStore((s) => s.consumePendingFiles);
  const setPendingFiles = useAppStore((s) => s.setPendingFiles);
  const pushToast = useAppStore((s) => s.pushToast);
  const announce = useAppStore((s) => s.announce);
  const recordHistory = useAuthStore((s) => s.syncRecordHistory);
  const requestSaveToLibrary = useAuthStore((s) => s.requestSaveToLibrary);

  const [rows, setRows] = useState<ImageJobRow[]>([]);
  const [mode, setMode] = useState<CompressMode>('preset');
  const [preset, setPreset] = useState<CompressionPreset>('balanced');
  const [manualQuality, setManualQuality] = useState(75);
  const [targetCfg, setTargetCfg] = useState<TargetSizeConfig>({
    enabled: true,
    value: 500,
    unit: 'KB',
  });
  const [outputFormat, setOutputFormat] = useState<ImageFormat | 'same'>('same');
  const [reduceColors, setReduceColors] = useState(false);
  const [backgroundHex, setBackgroundHex] = useState('#ffffff');
  const [resizeMaxEdge, setResizeMaxEdge] = useState<string>('none');
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const [running, setRunning] = useState(false);
  const [compareId, setCompareId] = useState<string | null>(null);
  const [sampleLoading, setSampleLoading] = useState(false);
  const activeJobsRef = useRef<ActiveImageJob[]>([]);
  const cancelledRef = useRef(false);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  const addFiles = useCallback(
    async (incoming: File[]) => {
      const { valid, rejected, truncatedByBatchLimit } = await validateFiles(
        incoming,
        'image',
        rowsRef.current.length,
      );

      if (truncatedByBatchLimit) {
        pushToast({ message: t('errors.TOO_MANY_FILES'), variant: 'warning' });
      }
      for (const fail of rejected) {
        if (fail.code === 'FILE_TOO_LARGE' && fail.limitBytes) {
          pushToast({
            message: t('errors.FILE_TOO_LARGE', {
              size: formatBytes(fail.file.size, i18n.language),
              limit: formatBytes(fail.limitBytes, i18n.language),
            }),
            variant: 'error',
          });
        } else {
          pushToast({ message: t('errors.FILE_TYPE'), variant: 'error' });
        }
      }

      if (valid.length === 0) return;

      const created: ImageJobRow[] = await Promise.all(
        valid.map(async ({ file, kind }) => {
          const imgKind = kind as ImageFormat;
          const dims = await probeImageDimensions(file);
          const originalUrl = URL.createObjectURL(file);
          const width = dims?.width ?? 0;
          const height = dims?.height ?? 0;
          return {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            file,
            kind: imgKind,
            width,
            height,
            originalUrl,
            thumbnailUrl: originalUrl,
            metaText:
              width > 0
                ? `${formatBytes(file.size, i18n.language)}, ${width} × ${height}, ${kindToExt(kind as DetectedFileKind).toUpperCase()}`
                : `${formatBytes(file.size, i18n.language)}, ${kindToExt(kind as DetectedFileKind).toUpperCase()}`,
            status: 'queued',
            progress: 0,
          };
        }),
      );

      setRows((prev) => [...prev, ...created]);
      announce(t('common.filesAdded', { count: created.length }));
    },
    [announce, i18n.language, pushToast, t],
  );

  useEffect(() => {
    const handoff = consumePendingFiles();
    if (handoff.length > 0) {
      void addFiles(handoff);
    }
  }, [addFiles, consumePendingFiles]);

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      activeJobsRef.current.forEach((j) => j.cancel());
      rowsRef.current.forEach((r) => {
        URL.revokeObjectURL(r.originalUrl);
        if (r.resultUrl) URL.revokeObjectURL(r.resultUrl);
      });
    };
  }, []);

  const handleRemove = (item: FileJobItem) => {
    const target = rows.find((r) => r.id === item.id);
    if (!target) return;
    setRows((prev) => prev.filter((r) => r.id !== item.id));
    if (compareId === item.id) setCompareId(null);

    let restored = false;
    pushToast({
      message: t('common.fileRemoved', { name: target.file.name }),
      variant: 'info',
      actionLabel: t('common.undo'),
      onAction: () => {
        restored = true;
        setRows((prev) => [target, ...prev]);
      },
    });

    window.setTimeout(() => {
      if (!restored) {
        URL.revokeObjectURL(target.originalUrl);
        if (target.resultUrl) URL.revokeObjectURL(target.resultUrl);
      }
    }, 5500);
  };

  const handleStartOver = () => {
    activeJobsRef.current.forEach((j) => j.cancel());
    rows.forEach((r) => {
      URL.revokeObjectURL(r.originalUrl);
      if (r.resultUrl) URL.revokeObjectURL(r.resultUrl);
    });
    setRows([]);
    setCompareId(null);
    setRunning(false);
  };

  const processRows = async (targetIds?: string[]) => {
    const itemsToRun = targetIds
      ? rowsRef.current.filter((r) => targetIds.includes(r.id))
      : rowsRef.current;

    if (itemsToRun.length === 0) return;

    cancelledRef.current = false;
    setRunning(true);
    activeJobsRef.current = [];

    // Reset statuses for items being run
    const idsSet = new Set(itemsToRun.map((r) => r.id));
    setRows((prev) =>
      prev.map((r) => {
        if (!idsSet.has(r.id)) return r;
        if (r.resultUrl) URL.revokeObjectURL(r.resultUrl);
        return {
          ...r,
          status: 'queued',
          progress: 0,
          resultBlob: undefined,
          resultUrl: undefined,
          notice: undefined,
          error: undefined,
          noSavings: undefined,
        };
      }),
    );

    const maxEdgeNum = resizeMaxEdge === 'none' ? undefined : Number(resizeMaxEdge);
    const targetBytes = mode === 'target' ? targetConfigToBytes(targetCfg) : undefined;
    const completedHistory: Array<{
      tool: 'image_compress';
      fileLabel: string;
      bytesBefore: number;
      bytesAfter: number;
    }> = [];

    for (const row of itemsToRun) {
      if (cancelledRef.current) break;

      setRows((prev) =>
        prev.map((r) => (r.id === row.id ? { ...r, status: 'processing', progress: 4 } : r)),
      );

      try {
        const buffer = await row.file.arrayBuffer();
        const job = runImageWorkerJob(
          {
            type: 'compress',
            id: row.id,
            buffer,
            inputMime: row.file.type || `image/${row.kind}`,
            inputFormat: row.kind,
            outputFormat,
            mode,
            preset,
            manualQuality,
            targetBytes,
            reduceColors,
            backgroundHex,
            resizeMaxEdge: maxEdgeNum,
          },
          (percent) => {
            setRows((prev) =>
              prev.map((r) => (r.id === row.id ? { ...r, progress: percent } : r)),
            );
          },
        );

        activeJobsRef.current = [job];
        const res = await job.promise;

        const resultBlob = new Blob([res.buffer], { type: res.mime });
        const resultUrl = URL.createObjectURL(resultBlob);
        const outputName = buildOutputFileName(
          row.file.name,
          'compressed',
          kindToExt(res.format),
        );

        const notice = res.scaledToHitTarget
          ? t('compressImage.targetFallbackNotice', { width: res.width, height: res.height })
          : undefined;

        setRows((prev) =>
          prev.map((r) =>
            r.id === row.id
              ? {
                  ...r,
                  status: 'done',
                  progress: 100,
                  resultBlob,
                  resultUrl,
                  outputName,
                  resultMeta: `${res.width} × ${res.height} · ${kindToExt(res.format).toUpperCase()}`,
                  noSavings: res.noSavings,
                  notice,
                  qualityPassed: res.ssimScore !== null ? res.ssimScore >= 0.92 : true,
                }
              : r,
          ),
        );

        completedHistory.push({
          tool: 'image_compress',
          fileLabel: row.file.name,
          bytesBefore: row.file.size,
          bytesAfter: resultBlob.size,
        });
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          setRows((prev) =>
            prev.map((r) => (r.id === row.id ? { ...r, status: 'queued', progress: 0 } : r)),
          );
          break;
        }
        const errCode = err instanceof Error ? err.name : 'UNKNOWN';
        const message =
          errCode === 'IMAGE_DECODE' ? t('errors.IMAGE_DECODE') : t('errors.UNKNOWN');
        setRows((prev) =>
          prev.map((r) =>
            r.id === row.id ? { ...r, status: 'failed', progress: 0, error: message } : r,
          ),
        );
      }
    }

    activeJobsRef.current = [];
    setRunning(false);
    if (completedHistory.length > 0) {
      recordHistory(completedHistory);
    }
    if (itemsToRun.length === 1 && completedHistory.length === 1) {
      setCompareId(itemsToRun[0].id);
    }
  };

  const handleCancel = () => {
    cancelledRef.current = true;
    activeJobsRef.current.forEach((j) => j.cancel());
    activeJobsRef.current = [];
    setRunning(false);
  };

  const doneRows = useMemo(
    () => rows.filter((r) => r.status === 'done' && r.resultBlob),
    [rows],
  );
  const allFinished = rows.length > 0 && !running && doneRows.length > 0;
  const totalBefore = useMemo(
    () => doneRows.reduce((acc, r) => acc + r.file.size, 0),
    [doneRows],
  );
  const totalAfter = useMemo(
    () => doneRows.reduce((acc, r) => acc + (r.resultBlob?.size ?? r.file.size), 0),
    [doneRows],
  );

  const avgProgress = useMemo(() => {
    if (!running || rows.length === 0) return 0;
    return Math.round(rows.reduce((acc, r) => acc + r.progress, 0) / rows.length);
  }, [rows, running]);

  const hasPngInput =
    outputFormat === 'png' || (outputFormat === 'same' && rows.some((r) => r.kind === 'png'));
  const showBgColor =
    outputFormat === 'jpeg' && rows.some((r) => r.kind === 'png' || r.kind === 'webp');

  const smallestInput = useMemo(
    () => (rows.length > 0 ? Math.min(...rows.map((r) => r.file.size)) : Infinity),
    [rows],
  );
  const targetAlreadySmaller =
    mode === 'target' && rows.length > 0 && targetConfigToBytes(targetCfg) > smallestInput;

  const compareRow = rows.find((r) => r.id === compareId && r.resultUrl);

  const handleDownloadAll = async () => {
    const items = doneRows
      .filter((r) => r.resultBlob)
      .map((r) => ({
        name: r.outputName ?? r.file.name,
        blob: r.resultBlob as Blob,
      }));
    if (items.length === 1) {
      triggerBlobDownload(items[0].blob, items[0].name);
      return;
    }
    await downloadAsZip(items, 'localpixel-compressed-images.zip');
  };

  const handleChainToResize = () => {
    const nextFiles = doneRows
      .filter((r) => r.resultBlob)
      .map(
        (r) =>
          new File([r.resultBlob as Blob], r.outputName ?? r.file.name, {
            type: (r.resultBlob as Blob).type,
          }),
      );
    setPendingFiles(nextFiles);
    navigate('/resize-image');
  };

  const totalInputSize = rows.reduce((a, r) => a + r.file.size, 0);

  const actionButton = running ? (
    <div className="flex gap-2">
      <Button variant="primary" size="lg" loading fullWidth disabled>
        {t('compressImage.compressing', { percent: avgProgress })}
      </Button>
      <Button variant="secondary" size="lg" onClick={handleCancel}>
        {t('common.cancel')}
      </Button>
    </div>
  ) : (
    <Button
      variant="primary"
      size="lg"
      fullWidth
      disabled={rows.length === 0}
      onClick={() => void processRows()}
    >
      {rows.length === 0
        ? t('common.chooseToStart')
        : t('compressImage.action', { count: rows.length })}
    </Button>
  );

  return (
    <ToolLayout
      title={t('tools.compressImage.name')}
      subtitle={t('compressImage.subtitle')}
      mobileSummary={
        rows.length > 0
          ? `${rows.length} file(s), ${formatBytes(totalInputSize, i18n.language)}`
          : undefined
      }
      actionButton={actionButton}
      left={
        <>
          {allFinished && (
            <ResultSummary
              count={doneRows.length}
              totalBefore={totalBefore}
              totalAfter={totalAfter}
              showZipButton={doneRows.length > 1}
              onDownloadAll={() => void handleDownloadAll()}
              onStartOver={handleStartOver}
              chainLabel={t('common.chainToResize')}
              onChainNext={handleChainToResize}
            />
          )}

          <Dropzone
            accept="image/jpeg,image/png,image/webp,image/avif"
            acceptedMimePrefixes={['image/']}
            helperText={t('common.imageLimitHint')}
            compact={rows.length > 0}
            disabled={running}
            sampleLabel={
              i18n.language.startsWith('id')
                ? 'Coba dengan foto sampel (1440×960)'
                : 'Try with sample photo (1440×960)'
            }
            sampleLoading={sampleLoading}
            onTrySample={async () => {
              setSampleLoading(true);
              try {
                const f = await generateSamplePhotoFile();
                await addFiles([f]);
              } finally {
                setSampleLoading(false);
              }
            }}
            onFiles={(f) => void addFiles(f)}
          />

          {rows.length > 0 && (
            <div className="space-y-2.5">
              {rows.map((row) => (
                <FileRow
                  key={row.id}
                  item={row}
                  canCompare
                  isComparing={compareId === row.id}
                  onCompare={(item) =>
                    setCompareId((curr) => (curr === item.id ? null : item.id))
                  }
                  onDownload={(item) => {
                    if (item.resultBlob) {
                      triggerBlobDownload(item.resultBlob, item.outputName ?? item.file.name);
                    }
                  }}
                  onSaveToLibrary={(item) => {
                    if (item.resultBlob) {
                      requestSaveToLibrary(item.resultBlob, item.outputName ?? item.file.name);
                    }
                  }}
                  onRenameOutput={(item, nextName) =>
                    setRows((prev) =>
                      prev.map((r) => (r.id === item.id ? { ...r, outputName: nextName } : r)),
                    )
                  }
                  onRemove={handleRemove}
                  onRetry={(item) => void processRows([item.id])}
                />
              ))}
            </div>
          )}

          {compareRow && compareRow.resultUrl && compareRow.resultBlob && (
            <ImageCompareView
              originalUrl={compareRow.originalUrl}
              resultUrl={compareRow.resultUrl}
              originalSize={compareRow.file.size}
              resultSize={compareRow.resultBlob.size}
              title={compareRow.file.name}
              onClose={() => setCompareId(null)}
            />
          )}
        </>
      }
      settings={
        <>
          <SegmentedControl<CompressMode>
            label={t('common.mode')}
            value={mode}
            disabled={running}
            options={[
              { value: 'preset', label: t('common.modePreset') },
              { value: 'target', label: t('common.modeTarget') },
              { value: 'manual', label: t('common.modeManual') },
            ]}
            onChange={setMode}
          />

          {mode === 'preset' && (
            <PresetCards value={preset} onChange={setPreset} disabled={running} />
          )}

          {mode === 'target' && (
            <QuickTargetControl
              value={targetCfg}
              onChange={setTargetCfg}
              disabled={running}
              alreadySmallerWarning={targetAlreadySmaller}
            />
          )}

          {mode === 'manual' && (
            <div className="rounded-[var(--radius-md)] border border-border bg-surface-2/60 p-3.5">
              <Slider
                label={t('common.quality')}
                value={manualQuality}
                min={10}
                max={100}
                unit="%"
                disabled={running}
                onChange={setManualQuality}
              />
            </div>
          )}

          <Select<ImageFormat | 'same'>
            label={t('common.outputFormat')}
            value={outputFormat}
            disabled={running}
            options={[
              { value: 'same', label: t('common.sameAsOriginal') },
              { value: 'jpeg', label: 'JPG (MozJPEG)' },
              { value: 'webp', label: 'WebP' },
              { value: 'avif', label: 'AVIF' },
              { value: 'png', label: 'PNG (Oxipng)' },
            ]}
            onChange={setOutputFormat}
          />

          {hasPngInput && (
            <Switch
              label={t('compressImage.reduceColors')}
              description={t('compressImage.reduceColorsDesc')}
              checked={reduceColors}
              onCheckedChange={setReduceColors}
              disabled={running}
            />
          )}

          {showBgColor && (
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-text">
                {t('convertImage.bgColor')}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={backgroundHex}
                  disabled={running}
                  onChange={(e) => setBackgroundHex(e.target.value)}
                  className="h-10 w-12 cursor-pointer rounded-[var(--radius-sm)] border border-border-strong bg-surface p-1"
                />
                <input
                  type="text"
                  value={backgroundHex}
                  disabled={running}
                  onChange={(e) => setBackgroundHex(e.target.value)}
                  className="h-10 flex-1 rounded-[var(--radius-sm)] border border-border-strong bg-surface px-3 font-mono text-sm text-text"
                />
              </div>
            </div>
          )}

          {/* Advanced disclosure */}
          <div className="border-t border-border pt-3">
            <button
              type="button"
              aria-expanded={advancedOpen}
              onClick={() => setAdvancedOpen((v) => !v)}
              className="flex w-full items-center justify-between py-1 text-sm font-medium text-text"
            >
              <span className="inline-flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-text-muted" aria-hidden="true" />
                {t('common.advancedOptions')}
              </span>
              <ChevronDown
                className={`h-4 w-4 text-text-muted transition-transform ${advancedOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>

            {advancedOpen && (
              <div className="mt-3 space-y-3">
                <Select<string>
                  label={t('resizeImage.longEdgePresets')}
                  value={resizeMaxEdge}
                  disabled={running}
                  options={[
                    { value: 'none', label: t('compressPdf.resOriginal') },
                    { value: '3840', label: '3840 px (4K)' },
                    { value: '1920', label: '1920 px (Full HD)' },
                    { value: '1280', label: '1280 px (Web)' },
                    { value: '1080', label: '1080 px (Marketplace)' },
                    { value: '640', label: '640 px (Thumbnail)' },
                  ]}
                  onChange={setResizeMaxEdge}
                />
              </div>
            )}
          </div>

          <PresetBar
            tool="image_compress"
            disabled={running}
            currentSettings={{
              mode,
              preset,
              manualQuality,
              targetCfg,
              outputFormat,
              reduceColors,
              resizeMaxEdge,
            }}
            onApply={(s) => {
              if (s.mode === 'preset' || s.mode === 'target' || s.mode === 'manual')
                setMode(s.mode);
              if (s.preset === 'light' || s.preset === 'balanced' || s.preset === 'strong')
                setPreset(s.preset);
              if (typeof s.manualQuality === 'number') setManualQuality(s.manualQuality);
              if (s.targetCfg && typeof s.targetCfg === 'object') {
                setTargetCfg(s.targetCfg as TargetSizeConfig);
              }
              if (typeof s.outputFormat === 'string') {
                setOutputFormat(s.outputFormat as ImageFormat | 'same');
              }
              if (typeof s.reduceColors === 'boolean') setReduceColors(s.reduceColors);
              if (typeof s.resizeMaxEdge === 'string') setResizeMaxEdge(s.resizeMaxEdge);
            }}
          />
        </>
      }
    />
  );
}
