import { ArrowRight, Download, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Dropzone } from '../../components/shared/Dropzone';
import { ToolLayout } from '../../components/shared/ToolLayout';
import { Button } from '../../components/ui/Button';
import { FileNameInput } from '../../components/ui/FileNameInput';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { Select } from '../../components/ui/Select';
import { downloadAsZip, triggerBlobDownload } from '../../lib/download';
import { validateFiles } from '../../lib/fileValidation';
import { formatBytes, parsePageRange, sanitizeFileName, splitFileName } from '../../lib/format';
import { getPdfInfo, openPdfDocument, renderPdfPageToBlob } from '../../lib/pdfRender';
import { useAppStore } from '../../store/appStore';

interface ExportedPage {
  id: string;
  pageNumber: number;
  name: string;
  blob: Blob;
  url: string;
  width: number;
  height: number;
}

type ExportFormat = 'png' | 'jpeg' | 'webp';
type ScaleOption = '1' | '2' | '3';

export function PdfToImagePage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const consumePendingFiles = useAppStore((s) => s.consumePendingFiles);
  const setPendingFiles = useAppStore((s) => s.setPendingFiles);
  const pushToast = useAppStore((s) => s.pushToast);
  const recordHistory = useAppStore((s) => s.recordHistory);

  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [thumbUrl, setThumbUrl] = useState<string | undefined>();
  const [rangeText, setRangeText] = useState('');
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [customPrefix, setCustomPrefix] = useState('');
  const [format, setFormat] = useState<ExportFormat>('png');
  const [scale, setScale] = useState<ScaleOption>('2');
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [exported, setExported] = useState<ExportedPage[]>([]);

  const exportedRef = useRef(exported);
  exportedRef.current = exported;

  const clearExported = () => {
    exportedRef.current.forEach((p) => URL.revokeObjectURL(p.url));
    setExported([]);
  };

  const loadPdf = useCallback(
    async (incoming: File[]) => {
      const { valid, rejected } = await validateFiles(incoming.slice(0, 1), 'pdf', 0);
      if (rejected.length > 0 && valid.length === 0) {
        pushToast({ message: t('errors.FILE_TYPE'), variant: 'error' });
        return;
      }
      const chosen = valid[0]?.file;
      if (!chosen) return;

      try {
        const info = await getPdfInfo(await chosen.arrayBuffer());
        clearExported();
        setPdfFile(chosen);
        setPageCount(info.pageCount);
        setThumbUrl(info.thumbnailUrl);
        setRangeText('');
        setRangeError(null);
        setCustomPrefix('');
      } catch {
        pushToast({ message: t('errors.PDF_UNREADABLE'), variant: 'error' });
      }
    },
    [pushToast, t],
  );

  useEffect(() => {
    const handoff = consumePendingFiles();
    if (handoff.length > 0) void loadPdf(handoff);
  }, [consumePendingFiles, loadPdf]);

  useEffect(() => {
    return () => {
      exportedRef.current.forEach((p) => URL.revokeObjectURL(p.url));
    };
  }, []);

  const handleExport = async () => {
    if (!pdfFile || pageCount === 0) return;

    const indices = parsePageRange(rangeText, pageCount);
    if (!indices) {
      setRangeError(t('pdfToImage.pageRangeError'));
      return;
    }
    setRangeError(null);
    clearExported();
    setExporting(true);
    setProgress(5);

    try {
      const { doc, dispose } = await openPdfDocument(await pdfFile.arrayBuffer());
      const { stem } = splitFileName(pdfFile.name);
      const effectivePrefix = sanitizeFileName(customPrefix.trim() || stem);
      const ext = format === 'jpeg' ? 'jpg' : format;
      const numericScale = Number(scale);
      const out: ExportedPage[] = [];

      try {
        for (let i = 0; i < indices.length; i++) {
          const pageNum = indices[i] + 1;
          const rendered = await renderPdfPageToBlob(doc, pageNum, format, numericScale, 0.9);
          const url = URL.createObjectURL(rendered.blob);
          out.push({
            id: `${pageNum}-${Date.now()}`,
            pageNumber: pageNum,
            name: `${effectivePrefix}-page-${String(pageNum).padStart(2, '0')}.${ext}`,
            blob: rendered.blob,
            url,
            width: rendered.width,
            height: rendered.height,
          });
          setProgress(Math.round(((i + 1) / indices.length) * 100));
        }
      } finally {
        await dispose();
      }

      setExported(out);
      recordHistory([
        {
          tool: 'pdf_to_image',
          fileLabel: `${effectivePrefix} (${out.length} pages)`,
          bytesBefore: pdfFile.size,
          bytesAfter: out.reduce((a, item) => a + item.blob.size, 0),
        },
      ]);
    } catch {
      pushToast({ message: t('errors.PDF_UNREADABLE'), variant: 'error' });
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadAll = async () => {
    if (exported.length === 0) return;
    if (exported.length === 1) {
      triggerBlobDownload(exported[0].blob, exported[0].name);
      return;
    }
    const fallbackStem = pdfFile ? splitFileName(pdfFile.name).stem : 'pdf';
    const baseName = sanitizeFileName(customPrefix.trim() || fallbackStem);
    await downloadAsZip(
      exported.map((e) => ({ name: e.name, blob: e.blob })),
      `${baseName}-pages.zip`,
    );
  };

  const handleChainToCompress = () => {
    const files = exported.map((p) => new File([p.blob], p.name, { type: p.blob.type }));
    setPendingFiles(files);
    navigate('/compress-image');
  };

  const actionButton = (
    <Button
      variant="primary"
      size="lg"
      fullWidth
      loading={exporting}
      disabled={!pdfFile || exporting}
      onClick={() => void handleExport()}
    >
      {exporting
        ? t('pdfToImage.exporting', { percent: progress })
        : !pdfFile
          ? t('common.chooseToStart')
          : t('pdfToImage.action', { count: 1 })}
    </Button>
  );

  return (
    <ToolLayout
      title={t('tools.pdfToImage.name')}
      subtitle={t('pdfToImage.subtitle')}
      mobileSummary={
        pdfFile ? `${t('compressPdf.pagesCount', { count: pageCount })}` : undefined
      }
      actionButton={actionButton}
      left={
        <>
          {exported.length > 0 && (
            <section className="rounded-[var(--radius-md)] border border-primary/40 bg-primary-tint/50 p-5">
              <h2 className="text-xl font-semibold text-text">
                {t('pdfToImage.pagesExported', { count: exported.length })}
              </h2>
              <div className="mt-3 flex flex-wrap gap-2.5">
                <Button
                  variant="primary"
                  icon={<Download className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => void handleDownloadAll()}
                >
                  {exported.length > 1 ? t('common.downloadAllZip') : t('common.download')}
                </Button>
                <Button
                  variant="secondary"
                  icon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                  onClick={handleChainToCompress}
                >
                  {t('tools.compressImage.name')}
                </Button>
              </div>
            </section>
          )}

          <Dropzone
            accept="application/pdf,.pdf"
            acceptedMimePrefixes={['application/pdf']}
            helperText={t('common.pdfLimitHint')}
            compact={Boolean(pdfFile)}
            multiple={false}
            disabled={exporting}
            onFiles={(f) => void loadPdf(f)}
          />

          {pdfFile && (
            <div className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-surface p-3.5">
              <div className="flex min-w-0 items-center gap-3">
                {thumbUrl && (
                  <img
                    src={thumbUrl}
                    alt={pdfFile.name}
                    className="h-12 w-10 shrink-0 rounded border border-border object-cover"
                  />
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-text">{pdfFile.name}</p>
                  <p className="tabular-nums text-xs text-text-muted">
                    {formatBytes(pdfFile.size, i18n.language)} ·{' '}
                    {t('compressPdf.pagesCount', { count: pageCount })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  clearExported();
                  setPdfFile(null);
                  setPageCount(0);
                  setThumbUrl(undefined);
                }}
                aria-label={t('common.remove')}
                className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-sm)] text-text-muted hover:bg-danger-bg hover:text-danger"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {exported.length > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {exported.map((page) => (
                <div
                  key={page.id}
                  className="overflow-hidden rounded-[var(--radius-md)] border border-border bg-surface"
                >
                  <div className="aspect-[3/4] overflow-hidden bg-surface-2 p-2">
                    <img
                      src={page.url}
                      alt={page.name}
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-border px-3 py-2">
                    <div className="min-w-0">
                      <p className="tabular-nums truncate text-xs font-semibold text-text">
                        Page {page.pageNumber}
                      </p>
                      <p className="tabular-nums text-[11px] text-text-muted">
                        {formatBytes(page.blob.size, i18n.language)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => triggerBlobDownload(page.blob, page.name)}
                      aria-label={`${t('common.download')} ${page.name}`}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-border-strong text-text hover:bg-surface-2"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      }
      settings={
        <>
          <div className="space-y-1.5">
            <label htmlFor="page-range-input" className="block text-sm font-medium text-text">
              {t('pdfToImage.pageRange')}
            </label>
            <input
              id="page-range-input"
              type="text"
              value={rangeText}
              disabled={!pdfFile || exporting}
              placeholder={t('pdfToImage.pageRangePlaceholder')}
              aria-invalid={Boolean(rangeError)}
              onChange={(e) => {
                setRangeText(e.target.value);
                setRangeError(null);
              }}
              onBlur={() => {
                if (pdfFile && rangeText.trim() && !parsePageRange(rangeText, pageCount)) {
                  setRangeError(t('pdfToImage.pageRangeError'));
                }
              }}
              className="h-11 w-full rounded-[var(--radius-sm)] border border-border-strong bg-surface px-3 text-sm text-text disabled:opacity-50"
            />
            {rangeError && <p className="text-xs font-medium text-danger">{rangeError}</p>}
          </div>

          <Select<ExportFormat>
            label={t('common.outputFormat')}
            value={format}
            disabled={exporting}
            options={[
              { value: 'png', label: 'PNG (Sharpest for text)' },
              { value: 'jpeg', label: 'JPG (Smaller size)' },
              { value: 'webp', label: 'WebP (Smallest)' },
            ]}
            onChange={setFormat}
          />

          <SegmentedControl<ScaleOption>
            label={t('pdfToImage.scale')}
            value={scale}
            disabled={exporting}
            options={[
              { value: '1', label: '1×' },
              { value: '2', label: '2× (HD)' },
              { value: '3', label: '3× (Print)' },
            ]}
            onChange={setScale}
          />

          <FileNameInput
            label={t('common.fileNamePrefix')}
            value={customPrefix}
            placeholder={pdfFile ? splitFileName(pdfFile.name).stem : 'document'}
            helper={t('common.fileNamePrefixHelper')}
            disabled={exporting}
            onChange={setCustomPrefix}
          />
        </>
      }
    />
  );
}
