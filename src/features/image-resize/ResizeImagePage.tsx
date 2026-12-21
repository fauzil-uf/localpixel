import { Lock, Unlock } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { ImageCompareView } from '../../components/shared/CompareView';
import { Dropzone } from '../../components/shared/Dropzone';
import { FileRow, type FileJobItem } from '../../components/shared/FileRow';
import { PresetBar } from '../../components/shared/PresetBar';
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
import { useAppStore } from '../../store/appStore';
import type { ImageFormat } from '../../workers/image.types';

interface ResizeRow extends FileJobItem {
  kind: ImageFormat;
  width: number;
  height: number;
  originalUrl: string;
}

type ResizeMode = 'dimensions' | 'percent' | 'longEdge';

const LONG_EDGE_CHIPS = [640, 1080, 1920, 3840];

export function ResizeImagePage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const consumePendingFiles = useAppStore((s) => s.consumePendingFiles);
  const setPendingFiles = useAppStore((s) => s.setPendingFiles);
  const pushToast = useAppStore((s) => s.pushToast);
  const recordHistory = useAppStore((s) => s.recordHistory);

  const [rows, setRows] = useState<ResizeRow[]>([]);
  const [mode, setMode] = useState<ResizeMode>('dimensions');
  const [widthInput, setWidthInput] = useState(1200);
  const [heightInput, setHeightInput] = useState(900);
  const [lockAspect, setLockAspect] = useState(true);
  const [percent, setPercent] = useState(50);
  const [longEdge, setLongEdge] = useState(1080);
  const [allowEnlarging, setAllowEnlarging] = useState(false);
  const [outputFormat, setOutputFormat] = useState<ImageFormat | 'same'>('same');
  const [quality, setQuality] = useState(85);
  const [running, setRunning] = useState(false);
  const [compareId, setCompareId] = useState<string | null>(null);

  const activeJobsRef = useRef<ActiveImageJob[]>([]);
  const cancelledRef = useRef(false);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  const firstRow = rows[0];
  const baseRatio =
    firstRow && firstRow.width > 0 && firstRow.height > 0
      ? firstRow.width / firstRow.height
      : 4 / 3;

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
      if (rejected.length > 0 && valid.length === 0) {
        pushToast({ message: t('errors.FILE_TYPE'), variant: 'error' });
        return;
      }

      const created: ResizeRow[] = await Promise.all(
        valid.map(async ({ file, kind }) => {
          const dims = await probeImageDimensions(file);
          const originalUrl = URL.createObjectURL(file);
          const width = dims?.width ?? 0;
          const height = dims?.height ?? 0;
          return {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            file,
            kind: kind as ImageFormat,
            width,
            height,
            originalUrl,
            thumbnailUrl: originalUrl,
            metaText:
              width > 0
                ? `${formatBytes(file.size, i18n.language)}, ${width} × ${height}, ${kindToExt(kind as DetectedFileKind).toUpperCase()}`
                : formatBytes(file.size, i18n.language),
            status: 'queued',
            progress: 0,
          };
        }),
      );

      if (rowsRef.current.length === 0 && created[0] && created[0].width > 0) {
        const w = Math.min(created[0].width, 1920);
        const h = Math.max(1, Math.round(w / (created[0].width / created[0].height)));
        setWidthInput(w);
        setHeightInput(h);
      }

      setRows((prev) => [...prev, ...created]);
    },
    [i18n.language, pushToast, t],
  );

  useEffect(() => {
    const handoff = consumePendingFiles();
    if (handoff.length > 0) void addFiles(handoff);
  }, [addFiles, consumePendingFiles]);

  useEffect(() => {
    return () => {
      activeJobsRef.current.forEach((j) => j.cancel());
      rowsRef.current.forEach((r) => {
        URL.revokeObjectURL(r.originalUrl);
        if (r.resultUrl) URL.revokeObjectURL(r.resultUrl);
      });
    };
  }, []);

  const computeTargetDims = useCallback(
    (origW: number, origH: number): { width: number; height: number } => {
      if (origW <= 0 || origH <= 0) return { width: widthInput, height: heightInput };

      let tw = origW;
      let th = origH;

      if (mode === 'dimensions') {
        tw = Math.max(1, Math.round(widthInput));
        th = lockAspect
          ? Math.max(1, Math.round((tw / origW) * origH))
          : Math.max(1, Math.round(heightInput));
      } else if (mode === 'percent') {
        const scale = percent / 100;
        tw = Math.max(1, Math.round(origW * scale));
        th = Math.max(1, Math.round(origH * scale));
      } else {
        const currentLong = Math.max(origW, origH);
        const scale = longEdge / currentLong;
        tw = Math.max(1, Math.round(origW * scale));
        th = Math.max(1, Math.round(origH * scale));
      }

      if (!allowEnlarging && (tw > origW || th > origH)) {
        const downScale = Math.min(origW / tw, origH / th, 1);
        tw = Math.max(1, Math.round(tw * downScale));
        th = Math.max(1, Math.round(th * downScale));
      }

      return { width: tw, height: th };
    },
    [allowEnlarging, heightInput, lockAspect, longEdge, mode, percent, widthInput],
  );

  const handleWidthChange = (raw: string) => {
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return;
    const clamped = Math.min(12000, Math.round(n));
    setWidthInput(clamped);
    if (lockAspect) {
      setHeightInput(Math.max(1, Math.round(clamped / baseRatio)));
    }
  };

  const handleHeightChange = (raw: string) => {
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return;
    const clamped = Math.min(12000, Math.round(n));
    setHeightInput(clamped);
    if (lockAspect) {
      setWidthInput(Math.max(1, Math.round(clamped * baseRatio)));
    }
  };

  const processRows = async (targetIds?: string[]) => {
    const items = targetIds
      ? rowsRef.current.filter((r) => targetIds.includes(r.id))
      : rowsRef.current;
    if (items.length === 0) return;

    cancelledRef.current = false;
    setRunning(true);
    const completedHistory: Array<{
      tool: 'image_resize';
      fileLabel: string;
      bytesBefore: number;
      bytesAfter: number;
    }> = [];

    for (const row of items) {
      if (cancelledRef.current) break;
      setRows((prev) =>
        prev.map((r) =>
          r.id === row.id ? { ...r, status: 'processing', progress: 10, error: undefined } : r,
        ),
      );

      try {
        const dims = computeTargetDims(row.width, row.height);
        const buffer = await row.file.arrayBuffer();
        const job = runImageWorkerJob(
          {
            type: 'resize',
            id: row.id,
            buffer,
            inputMime: row.file.type || `image/${row.kind}`,
            inputFormat: row.kind,
            outputFormat,
            targetWidth: dims.width,
            targetHeight: dims.height,
            quality,
            backgroundHex: '#ffffff',
          },
          (p) => {
            setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, progress: p } : r)));
          },
        );
        activeJobsRef.current = [job];
        const res = await job.promise;

        const resultBlob = new Blob([res.buffer], { type: res.mime });
        const resultUrl = URL.createObjectURL(resultBlob);
        const outputName = buildOutputFileName(row.file.name, 'resized', kindToExt(res.format));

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
                  resultMeta: `${res.width} × ${res.height} px`,
                }
              : r,
          ),
        );

        completedHistory.push({
          tool: 'image_resize',
          fileLabel: row.file.name,
          bytesBefore: row.file.size,
          bytesAfter: resultBlob.size,
        });
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') break;
        setRows((prev) =>
          prev.map((r) =>
            r.id === row.id
              ? { ...r, status: 'failed', progress: 0, error: t('errors.UNKNOWN') }
              : r,
          ),
        );
      }
    }

    activeJobsRef.current = [];
    setRunning(false);
    if (completedHistory.length > 0) recordHistory(completedHistory);
  };

  const handleCancel = () => {
    cancelledRef.current = true;
    activeJobsRef.current.forEach((j) => j.cancel());
    activeJobsRef.current = [];
    setRunning(false);
  };

  const doneRows = useMemo(() => rows.filter((r) => r.status === 'done' && r.resultBlob), [rows]);
  const previewDims = firstRow ? computeTargetDims(firstRow.width, firstRow.height) : null;
  const compareRow = rows.find((r) => r.id === compareId && r.resultUrl);

  const handleDownloadAll = async () => {
    const items = doneRows
      .filter((r) => r.resultBlob)
      .map((r) => ({ name: r.outputName ?? r.file.name, blob: r.resultBlob as Blob }));
    if (items.length === 1) {
      triggerBlobDownload(items[0].blob, items[0].name);
      return;
    }
    await downloadAsZip(items, 'localpixel-resized-images.zip');
  };

  const handleChainToCompress = () => {
    const files = doneRows
      .filter((r) => r.resultBlob)
      .map(
        (r) =>
          new File([r.resultBlob as Blob], r.outputName ?? r.file.name, {
            type: (r.resultBlob as Blob).type,
          }),
      );
    setPendingFiles(files);
    navigate('/compress-image');
  };

  const actionButton = running ? (
    <div className="flex gap-2">
      <Button variant="primary" size="lg" loading fullWidth disabled>
        {t('resizeImage.resizing', { percent: 50 })}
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
        : t('resizeImage.action', { count: rows.length })}
    </Button>
  );

  return (
    <ToolLayout
      title={t('tools.resizeImage.name')}
      subtitle={t('resizeImage.subtitle')}
      mobileSummary={rows.length > 0 ? `${rows.length} file(s)` : undefined}
      actionButton={actionButton}
      left={
        <>
          {doneRows.length > 0 && !running && (
            <ResultSummary
              count={doneRows.length}
              totalBefore={doneRows.reduce((a, r) => a + r.file.size, 0)}
              totalAfter={doneRows.reduce((a, r) => a + (r.resultBlob?.size ?? r.file.size), 0)}
              showZipButton={doneRows.length > 1}
              onDownloadAll={() => void handleDownloadAll()}
              onStartOver={() => {
                rows.forEach((r) => {
                  URL.revokeObjectURL(r.originalUrl);
                  if (r.resultUrl) URL.revokeObjectURL(r.resultUrl);
                });
                setRows([]);
                setCompareId(null);
              }}
              chainLabel={t('tools.compressImage.name')}
              onChainNext={handleChainToCompress}
            />
          )}

          <Dropzone
            accept="image/jpeg,image/png,image/webp,image/avif"
            acceptedMimePrefixes={['image/']}
            helperText={t('common.imageLimitHint')}
            compact={rows.length > 0}
            disabled={running}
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
                  onRenameOutput={(item, nextName) =>
                    setRows((prev) =>
                      prev.map((r) => (r.id === item.id ? { ...r, outputName: nextName } : r)),
                    )
                  }
                  onRemove={(item) => {
                    setRows((prev) => prev.filter((r) => r.id !== item.id));
                    if (compareId === item.id) setCompareId(null);
                  }}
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
          <SegmentedControl<ResizeMode>
            label={t('common.mode')}
            value={mode}
            disabled={running}
            options={[
              { value: 'dimensions', label: t('resizeImage.modeDimensions') },
              { value: 'percent', label: t('resizeImage.modePercent') },
              { value: 'longEdge', label: t('resizeImage.modeLongEdge') },
            ]}
            onChange={setMode}
          />

          {mode === 'dimensions' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-text-muted">
                    {t('resizeImage.width')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={12000}
                    value={widthInput}
                    disabled={running}
                    onChange={(e) => handleWidthChange(e.target.value)}
                    className="tabular-nums h-11 w-full rounded-[var(--radius-sm)] border border-border-strong bg-surface px-3 text-sm font-medium text-text"
                  />
                </div>
                <button
                  type="button"
                  aria-pressed={lockAspect}
                  aria-label={t('resizeImage.lockAspect')}
                  title={t('resizeImage.lockAspect')}
                  onClick={() => setLockAspect((v) => !v)}
                  className={`inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-sm)] border transition-colors ${
                    lockAspect
                      ? 'border-primary bg-primary-tint text-primary'
                      : 'border-border-strong bg-surface text-text-muted'
                  }`}
                >
                  {lockAspect ? (
                    <Lock className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Unlock className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
                <div>
                  <label className="mb-1 block text-xs font-medium text-text-muted">
                    {t('resizeImage.height')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={12000}
                    value={heightInput}
                    disabled={running}
                    onChange={(e) => handleHeightChange(e.target.value)}
                    className="tabular-nums h-11 w-full rounded-[var(--radius-sm)] border border-border-strong bg-surface px-3 text-sm font-medium text-text"
                  />
                </div>
              </div>
            </div>
          )}

          {mode === 'percent' && (
            <Slider
              label={t('resizeImage.percent')}
              value={percent}
              min={10}
              max={allowEnlarging ? 200 : 100}
              unit="%"
              disabled={running}
              onChange={setPercent}
            />
          )}

          {mode === 'longEdge' && (
            <div className="space-y-2.5">
              <span className="block text-xs font-medium text-text-muted">
                {t('resizeImage.longEdgePresets')}
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {LONG_EDGE_CHIPS.map((px) => (
                  <button
                    key={px}
                    type="button"
                    aria-pressed={longEdge === px}
                    onClick={() => setLongEdge(px)}
                    className={`tabular-nums h-10 rounded-[var(--radius-sm)] border text-sm font-medium ${
                      longEdge === px
                        ? 'border-primary bg-primary-tint text-primary'
                        : 'border-border-strong bg-surface text-text hover:bg-surface-2'
                    }`}
                  >
                    {px} px
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={64}
                max={12000}
                value={longEdge}
                onChange={(e) => setLongEdge(Math.max(64, Number(e.target.value) || 64))}
                aria-label="Custom long edge px"
                className="tabular-nums h-10 w-full rounded-[var(--radius-sm)] border border-border-strong bg-surface px-3 text-sm text-text"
              />
            </div>
          )}

          {previewDims && (
            <div className="tabular-nums rounded-[var(--radius-sm)] bg-surface-2 px-3 py-2 text-xs font-medium text-text">
              {t('resizeImage.outputEstimate', {
                width: previewDims.width,
                height: previewDims.height,
              })}
            </div>
          )}

          <Switch
            label={t('resizeImage.allowEnlarging')}
            description={allowEnlarging ? t('resizeImage.enlargingNotice') : undefined}
            checked={allowEnlarging}
            onCheckedChange={setAllowEnlarging}
            disabled={running}
          />

          <Select<ImageFormat | 'same'>
            label={t('common.outputFormat')}
            value={outputFormat}
            disabled={running}
            options={[
              { value: 'same', label: t('common.sameAsOriginal') },
              { value: 'jpeg', label: 'JPG' },
              { value: 'webp', label: 'WebP' },
              { value: 'png', label: 'PNG' },
              { value: 'avif', label: 'AVIF' },
            ]}
            onChange={setOutputFormat}
          />

          {outputFormat !== 'png' && (
            <Slider
              label={t('common.quality')}
              value={quality}
              min={40}
              max={100}
              unit="%"
              disabled={running}
              onChange={setQuality}
            />
          )}

          <PresetBar
            tool="image_resize"
            disabled={running}
            currentSettings={{ mode, widthInput, heightInput, percent, longEdge, outputFormat, quality }}
            onApply={(s) => {
              if (s.mode === 'dimensions' || s.mode === 'percent' || s.mode === 'longEdge')
                setMode(s.mode);
              if (typeof s.widthInput === 'number') setWidthInput(s.widthInput);
              if (typeof s.heightInput === 'number') setHeightInput(s.heightInput);
              if (typeof s.percent === 'number') setPercent(s.percent);
              if (typeof s.longEdge === 'number') setLongEdge(s.longEdge);
              if (typeof s.outputFormat === 'string')
                setOutputFormat(s.outputFormat as ImageFormat | 'same');
              if (typeof s.quality === 'number') setQuality(s.quality);
            }}
          />
        </>
      }
    />
  );
}
