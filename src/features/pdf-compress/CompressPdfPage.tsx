import { AlertTriangle, ChevronDown, SlidersHorizontal } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PdfCompareView } from '../../components/shared/CompareView';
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
import { validateFiles } from '../../lib/fileValidation';
import { buildOutputFileName, formatBytes } from '../../lib/format';
import { compressPdfFile } from '../../lib/pdfCompressEngine';
import { getPdfInfo } from '../../lib/pdfRender';
import { generateSamplePdfFile } from '../../lib/sampleGenerator';
import { useAppStore } from '../../store/appStore';
import { useAuthStore } from '../../store/authStore';

interface PdfJobRow extends FileJobItem {
  pageCount: number;
}

type PdfMode = 'preset' | 'target' | 'manual';

export function CompressPdfPage() {
  const { t, i18n } = useTranslation();
  const consumePendingFiles = useAppStore((s) => s.consumePendingFiles);
  const pushToast = useAppStore((s) => s.pushToast);
  const announce = useAppStore((s) => s.announce);
  const recordHistory = useAuthStore((s) => s.syncRecordHistory);
  const requestSaveToLibrary = useAuthStore((s) => s.requestSaveToLibrary);

  const [rows, setRows] = useState<PdfJobRow[]>([]);
  const [mode, setMode] = useState<PdfMode>('preset');
  const [preset, setPreset] = useState<CompressionPreset>('balanced');
  const [manualQuality, setManualQuality] = useState(72);
  const [targetCfg, setTargetCfg] = useState<TargetSizeConfig>({
    enabled: true,
    value: 500,
    unit: 'KB',
  });
  const [removeMetadata, setRemoveMetadata] = useState(true);
  const [maxRes, setMaxRes] = useState<string>('preset');
  const [rasterMode, setRasterMode] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const [running, setRunning] = useState(false);
  const [compareId, setCompareId] = useState<string | null>(null);
  const [sampleLoading, setSampleLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  const addFiles = useCallback(
    async (incoming: File[]) => {
      const { valid, rejected, truncatedByBatchLimit } = await validateFiles(
        incoming,
        'pdf',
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

      const created: PdfJobRow[] = await Promise.all(
        valid.map(async ({ file }) => {
          let pageCount = 0;
          let thumbnailUrl: string | undefined;
          try {
            const info = await getPdfInfo(await file.arrayBuffer());
            pageCount = info.pageCount;
            thumbnailUrl = info.thumbnailUrl;
          } catch {
            // Encrypted or unreadable; surfaced on compress
          }
          return {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            file,
            pageCount,
            thumbnailUrl,
            metaText:
              pageCount > 0
                ? `${formatBytes(file.size, i18n.language)}, PDF, ${t('compressPdf.pagesCount', { count: pageCount })}`
                : `${formatBytes(file.size, i18n.language)}, PDF`,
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
    if (handoff.length > 0) void addFiles(handoff);
  }, [addFiles, consumePendingFiles]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleRemove = (item: FileJobItem) => {
    const target = rows.find((r) => r.id === item.id);
    if (!target) return;
    setRows((prev) => prev.filter((r) => r.id !== item.id));
    if (compareId === item.id) setCompareId(null);

    pushToast({
      message: t('common.fileRemoved', { name: target.file.name }),
      variant: 'info',
      actionLabel: t('common.undo'),
      onAction: () => {
        setRows((prev) => [target, ...prev]);
      },
    });
  };

  const processRows = async (targetIds?: string[]) => {
    const items = targetIds
      ? rowsRef.current.filter((r) => targetIds.includes(r.id))
      : rowsRef.current;
    if (items.length === 0) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);

    const maxLongEdgeOverride =
      maxRes === 'preset' ? undefined : maxRes === 'original' ? 0 : Number(maxRes);
    const targetBytes = mode === 'target' ? targetConfigToBytes(targetCfg) : undefined;

    const completedHistory: Array<{
      tool: 'pdf_compress';
      fileLabel: string;
      bytesBefore: number;
      bytesAfter: number;
    }> = [];

    for (const row of items) {
      if (controller.signal.aborted) break;

      setRows((prev) =>
        prev.map((r) =>
          r.id === row.id
            ? { ...r, status: 'processing', progress: 5, error: undefined, notice: undefined }
            : r,
        ),
      );

      try {
        const res = await compressPdfFile(
          row.file,
          {
            mode,
            preset,
            manualQuality,
            maxLongEdgeOverride,
            targetBytes,
            removeMetadata,
            rasterMode,
          },
          controller.signal,
          (percent) => {
            setRows((prev) =>
              prev.map((r) => (r.id === row.id ? { ...r, progress: percent } : r)),
            );
          },
        );

        const outputName = buildOutputFileName(row.file.name, 'compressed', 'pdf');
        const notice = res.targetUnreachable
          ? t('compressPdf.smallestWithoutRaster', {
              size: formatBytes(res.blob.size, i18n.language),
            })
          : undefined;

        setRows((prev) =>
          prev.map((r) =>
            r.id === row.id
              ? {
                  ...r,
                  pageCount: res.pageCount || r.pageCount,
                  status: 'done',
                  progress: 100,
                  resultBlob: res.blob,
                  outputName,
                  noSavings: res.noSavings,
                  notice,
                  resultMeta: t('compressPdf.pagesCount', { count: res.pageCount }),
                }
              : r,
          ),
        );

        completedHistory.push({
          tool: 'pdf_compress',
          fileLabel: row.file.name,
          bytesBefore: row.file.size,
          bytesAfter: res.blob.size,
        });
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          setRows((prev) =>
            prev.map((r) => (r.id === row.id ? { ...r, status: 'queued', progress: 0 } : r)),
          );
          break;
        }
        setRows((prev) =>
          prev.map((r) =>
            r.id === row.id
              ? { ...r, status: 'failed', progress: 0, error: t('errors.PDF_UNREADABLE') }
              : r,
          ),
        );
      }
    }

    abortRef.current = null;
    setRunning(false);
    if (completedHistory.length > 0) recordHistory(completedHistory);
    if (items.length === 1 && completedHistory.length === 1) {
      setCompareId(items[0].id);
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    setRunning(false);
  };

  const doneRows = useMemo(() => rows.filter((r) => r.status === 'done' && r.resultBlob), [rows]);
  const avgProgress = useMemo(() => {
    if (!running || rows.length === 0) return 0;
    return Math.round(rows.reduce((a, r) => a + r.progress, 0) / rows.length);
  }, [rows, running]);

  const compareRow = rows.find((r) => r.id === compareId && r.resultBlob);
  const smallestInput = rows.length > 0 ? Math.min(...rows.map((r) => r.file.size)) : Infinity;
  const targetAlreadySmaller =
    mode === 'target' && rows.length > 0 && targetConfigToBytes(targetCfg) > smallestInput;

  const handleDownloadAll = async () => {
    const items = doneRows
      .filter((r) => r.resultBlob)
      .map((r) => ({ name: r.outputName ?? r.file.name, blob: r.resultBlob as Blob }));
    if (items.length === 1) {
      triggerBlobDownload(items[0].blob, items[0].name);
      return;
    }
    await downloadAsZip(items, 'localpixel-compressed-pdfs.zip');
  };

  const totalInputBytes = rows.reduce((a, r) => a + r.file.size, 0);

  const actionButton = running ? (
    <div className="flex gap-2">
      <Button variant="primary" size="lg" loading fullWidth disabled>
        {t('compressPdf.compressing', { percent: avgProgress })}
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
        : t('compressPdf.action', { count: rows.length })}
    </Button>
  );

  return (
    <ToolLayout
      title={t('tools.compressPdf.name')}
      subtitle={t('compressPdf.subtitle')}
      mobileSummary={
        rows.length > 0
          ? `${rows.length} PDF(s), ${formatBytes(totalInputBytes, i18n.language)}`
          : undefined
      }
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
                setRows([]);
                setCompareId(null);
              }}
            />
          )}

          <Dropzone
            accept="application/pdf,.pdf"
            acceptedMimePrefixes={['application/pdf']}
            helperText={t('common.pdfLimitHint')}
            compact={rows.length > 0}
            disabled={running}
            sampleLabel={
              i18n.language.startsWith('id')
                ? 'Coba dengan PDF sampel (2 halaman)'
                : 'Try with sample PDF (2 pages)'
            }
            sampleLoading={sampleLoading}
            onTrySample={async () => {
              setSampleLoading(true);
              try {
                const f = await generateSamplePdfFile();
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

          {compareRow && compareRow.resultBlob && (
            <PdfCompareView
              originalFile={compareRow.file}
              resultBlob={compareRow.resultBlob}
              title={compareRow.file.name}
              pageCount={Math.max(1, compareRow.pageCount)}
              onClose={() => setCompareId(null)}
            />
          )}
        </>
      }
      settings={
        <>
          <SegmentedControl<PdfMode>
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
            <div className="space-y-3 rounded-[var(--radius-md)] border border-border bg-surface-2/60 p-3.5">
              <Slider
                label={t('common.quality')}
                value={manualQuality}
                min={30}
                max={95}
                unit="%"
                disabled={running}
                onChange={setManualQuality}
              />
              <Select<string>
                label={t('compressPdf.maxResolution')}
                value={maxRes}
                disabled={running}
                options={[
                  { value: 'preset', label: t('compressPdf.resPresetDefault') },
                  { value: '850', label: '72 DPI (~850 px)' },
                  { value: '1300', label: '110 DPI (~1300 px)' },
                  { value: '1750', label: '150 DPI (~1750 px)' },
                  { value: '2300', label: '200 DPI (~2300 px)' },
                  { value: 'original', label: t('compressPdf.resOriginal') },
                ]}
                onChange={setMaxRes}
              />
            </div>
          )}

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
                <Switch
                  label={t('common.removeMetadata')}
                  description={t('common.removeMetadataDesc')}
                  checked={removeMetadata}
                  onCheckedChange={setRemoveMetadata}
                  disabled={running}
                />

                {mode !== 'manual' && (
                  <Select<string>
                    label={t('compressPdf.maxResolution')}
                    value={maxRes}
                    disabled={running}
                    options={[
                      { value: 'preset', label: t('compressPdf.resPresetDefault') },
                      { value: '850', label: '72 DPI (~850 px)' },
                      { value: '1300', label: '110 DPI (~1300 px)' },
                      { value: '1750', label: '150 DPI (~1750 px)' },
                      { value: '2300', label: '200 DPI (~2300 px)' },
                      { value: 'original', label: t('compressPdf.resOriginal') },
                    ]}
                    onChange={setMaxRes}
                  />
                )}

                <Switch
                  label={t('compressPdf.rasterMode')}
                  checked={rasterMode}
                  onCheckedChange={setRasterMode}
                  disabled={running}
                />

                {rasterMode && (
                  <div className="flex items-start gap-2 rounded-[var(--radius-sm)] bg-warning-bg p-3 text-xs text-warning">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t('compressPdf.rasterWarning')}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          <PresetBar
            tool="pdf_compress"
            disabled={running}
            currentSettings={{
              mode,
              preset,
              manualQuality,
              targetCfg,
              removeMetadata,
              maxRes,
              rasterMode,
            }}
            onApply={(s) => {
              if (s.mode === 'preset' || s.mode === 'target' || s.mode === 'manual') setMode(s.mode);
              if (s.preset === 'light' || s.preset === 'balanced' || s.preset === 'strong')
                setPreset(s.preset);
              if (typeof s.manualQuality === 'number') setManualQuality(s.manualQuality);
              if (s.targetCfg && typeof s.targetCfg === 'object') {
                setTargetCfg(s.targetCfg as TargetSizeConfig);
              }
              if (typeof s.removeMetadata === 'boolean') setRemoveMetadata(s.removeMetadata);
              if (typeof s.maxRes === 'string') setMaxRes(s.maxRes);
              if (typeof s.rasterMode === 'boolean') setRasterMode(s.rasterMode);
            }}
          />
        </>
      }
    />
  );
}
