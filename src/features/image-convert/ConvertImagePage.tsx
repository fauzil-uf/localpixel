import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { ImageCompareView } from '../../components/shared/CompareView';
import { Dropzone } from '../../components/shared/Dropzone';
import { FileRow, type FileJobItem } from '../../components/shared/FileRow';
import { ResultSummary } from '../../components/shared/ResultSummary';
import { ToolLayout } from '../../components/shared/ToolLayout';
import { Button } from '../../components/ui/Button';
import { Select } from '../../components/ui/Select';
import { Slider } from '../../components/ui/Slider';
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

interface ConvertRow extends FileJobItem {
  kind: ImageFormat;
  originalUrl: string;
}

export function ConvertImagePage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const consumePendingFiles = useAppStore((s) => s.consumePendingFiles);
  const setPendingFiles = useAppStore((s) => s.setPendingFiles);
  const pushToast = useAppStore((s) => s.pushToast);
  const recordHistory = useAppStore((s) => s.recordHistory);

  const [rows, setRows] = useState<ConvertRow[]>([]);
  const [targetFormat, setTargetFormat] = useState<ImageFormat>('webp');
  const [quality, setQuality] = useState(82);
  const [backgroundHex, setBackgroundHex] = useState('#ffffff');
  const [running, setRunning] = useState(false);
  const [compareId, setCompareId] = useState<string | null>(null);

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
      if (rejected.length > 0 && valid.length === 0) {
        pushToast({ message: t('errors.FILE_TYPE'), variant: 'error' });
        return;
      }

      const created: ConvertRow[] = await Promise.all(
        valid.map(async ({ file, kind }) => {
          const dims = await probeImageDimensions(file);
          const originalUrl = URL.createObjectURL(file);
          return {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            file,
            kind: kind as ImageFormat,
            originalUrl,
            thumbnailUrl: originalUrl,
            metaText: dims
              ? `${formatBytes(file.size, i18n.language)}, ${dims.width} × ${dims.height}, ${kindToExt(kind as DetectedFileKind).toUpperCase()}`
              : formatBytes(file.size, i18n.language),
            status: 'queued',
            progress: 0,
          };
        }),
      );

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

  const processRows = async (targetIds?: string[]) => {
    const items = targetIds
      ? rowsRef.current.filter((r) => targetIds.includes(r.id))
      : rowsRef.current;
    if (items.length === 0) return;

    cancelledRef.current = false;
    setRunning(true);
    const completedHistory: Array<{
      tool: 'image_convert';
      fileLabel: string;
      bytesBefore: number;
      bytesAfter: number;
    }> = [];

    for (const row of items) {
      if (cancelledRef.current) break;
      setRows((prev) =>
        prev.map((r) =>
          r.id === row.id ? { ...r, status: 'processing', progress: 15, error: undefined } : r,
        ),
      );

      try {
        const buffer = await row.file.arrayBuffer();
        const job = runImageWorkerJob(
          {
            type: 'convert',
            id: row.id,
            buffer,
            inputMime: row.file.type || `image/${row.kind}`,
            inputFormat: row.kind,
            outputFormat: targetFormat,
            quality,
            backgroundHex,
          },
          (p) => {
            setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, progress: p } : r)));
          },
        );
        activeJobsRef.current = [job];
        const res = await job.promise;

        const resultBlob = new Blob([res.buffer], { type: res.mime });
        const resultUrl = URL.createObjectURL(resultBlob);
        const outputName = buildOutputFileName(row.file.name, 'converted', kindToExt(res.format));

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
                  resultMeta: kindToExt(res.format).toUpperCase(),
                }
              : r,
          ),
        );

        completedHistory.push({
          tool: 'image_convert',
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

  const doneRows = useMemo(() => rows.filter((r) => r.status === 'done' && r.resultBlob), [rows]);
  const compareRow = rows.find((r) => r.id === compareId && r.resultUrl);

  const handleDownloadAll = async () => {
    const items = doneRows
      .filter((r) => r.resultBlob)
      .map((r) => ({ name: r.outputName ?? r.file.name, blob: r.resultBlob as Blob }));
    if (items.length === 1) {
      triggerBlobDownload(items[0].blob, items[0].name);
      return;
    }
    await downloadAsZip(items, `localpixel-converted-${targetFormat}.zip`);
  };

  const handleChainToPdf = () => {
    const files = doneRows
      .filter((r) => r.resultBlob)
      .map(
        (r) =>
          new File([r.resultBlob as Blob], r.outputName ?? r.file.name, {
            type: (r.resultBlob as Blob).type,
          }),
      );
    setPendingFiles(files);
    navigate('/image-to-pdf');
  };

  const actionButton = running ? (
    <div className="flex gap-2">
      <Button variant="primary" size="lg" loading fullWidth disabled>
        {t('convertImage.converting', { percent: 50 })}
      </Button>
      <Button
        variant="secondary"
        size="lg"
        onClick={() => {
          cancelledRef.current = true;
          activeJobsRef.current.forEach((j) => j.cancel());
          setRunning(false);
        }}
      >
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
        : t('convertImage.action', { count: rows.length })}
    </Button>
  );

  return (
    <ToolLayout
      title={t('tools.convertImage.name')}
      subtitle={t('convertImage.subtitle')}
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
              chainLabel={t('common.chainToImageToPdf')}
              onChainNext={handleChainToPdf}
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
          <Select<ImageFormat>
            label={t('common.outputFormat')}
            value={targetFormat}
            disabled={running}
            options={[
              { value: 'webp', label: 'WebP (Smallest for web)' },
              { value: 'jpeg', label: 'JPG (Universal)' },
              { value: 'png', label: 'PNG (Lossless)' },
              { value: 'avif', label: 'AVIF (Next-gen)' },
            ]}
            onChange={setTargetFormat}
          />

          {targetFormat !== 'png' && (
            <Slider
              label={t('common.quality')}
              value={quality}
              min={20}
              max={100}
              unit="%"
              disabled={running}
              onChange={setQuality}
            />
          )}

          {targetFormat === 'jpeg' && (
            <div className="space-y-2 rounded-[var(--radius-md)] border border-border bg-surface-2/60 p-3.5">
              <label className="block text-sm font-medium text-text">
                {t('convertImage.bgColor')}
              </label>
              <p className="text-xs text-text-muted">{t('convertImage.bgColorDesc')}</p>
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
                <button
                  type="button"
                  onClick={() => setBackgroundHex('#ffffff')}
                  className="h-10 rounded-[var(--radius-sm)] border border-border-strong bg-surface px-2.5 text-xs font-medium text-text hover:bg-surface-2"
                >
                  White
                </button>
              </div>
            </div>
          )}
        </>
      }
    />
  );
}
