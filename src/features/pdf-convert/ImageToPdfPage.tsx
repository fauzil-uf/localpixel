import { ArrowDown, ArrowRight, ArrowUp, Download, GripVertical, X } from 'lucide-react';
import { PDFDocument } from 'pdf-lib';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Dropzone } from '../../components/shared/Dropzone';
import { ToolLayout } from '../../components/shared/ToolLayout';
import { Button } from '../../components/ui/Button';
import { FileNameInput } from '../../components/ui/FileNameInput';
import { Select } from '../../components/ui/Select';
import { triggerBlobDownload } from '../../lib/download';
import { probeImageDimensions, validateFiles } from '../../lib/fileValidation';
import { formatBytes, middleTruncate, resolveCustomFileName } from '../../lib/format';
import { useAppStore } from '../../store/appStore';

interface ImagePageItem {
  id: string;
  file: File;
  url: string;
  width: number;
  height: number;
}

type PageSizeOption = 'fit' | 'a4' | 'letter';
type MarginOption = 'none' | 'small' | 'medium';
type OrientationOption = 'auto' | 'portrait' | 'landscape';

const MM_TO_PT = 72 / 25.4;

async function fileToEmbeddableImage(
  pdfDoc: PDFDocument,
  file: File,
): Promise<Awaited<ReturnType<PDFDocument['embedJpg']>>> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (file.type === 'image/jpeg') {
    return pdfDoc.embedJpg(bytes);
  }
  if (file.type === 'image/png') {
    return pdfDoc.embedPng(bytes);
  }
  // Convert WebP / AVIF to PNG via canvas so pdf-lib can embed cleanly
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(bitmap, 0, 0);
    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG conversion failed'))), 'image/png');
    });
    canvas.width = 0;
    canvas.height = 0;
    return pdfDoc.embedPng(new Uint8Array(await pngBlob.arrayBuffer()));
  } finally {
    bitmap.close();
  }
}

export function ImageToPdfPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const consumePendingFiles = useAppStore((s) => s.consumePendingFiles);
  const setPendingFiles = useAppStore((s) => s.setPendingFiles);
  const pushToast = useAppStore((s) => s.pushToast);
  const recordHistory = useAppStore((s) => s.recordHistory);

  const [items, setItems] = useState<ImagePageItem[]>([]);
  const [pageSize, setPageSize] = useState<PageSizeOption>('a4');
  const [margin, setMargin] = useState<MarginOption>('small');
  const [orientation, setOrientation] = useState<OrientationOption>('auto');
  const [customFileName, setCustomFileName] = useState('');
  const [building, setBuilding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [resultBlob, setResultBlob] = useState<Blob | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const pdfFileName = resolveCustomFileName(customFileName, 'localpixel-images.pdf', 'pdf');

  const itemsRef = useRef(items);
  itemsRef.current = items;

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
          };
        }),
      );
      setItems((prev) => [...prev, ...added]);
      setResultBlob(null);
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
    setResultBlob(null);
  };

  const handleBuildPdf = async () => {
    if (items.length === 0) return;
    setBuilding(true);
    setProgress(5);
    setResultBlob(null);

    try {
      const pdfDoc = await PDFDocument.create();
      const marginPt = margin === 'none' ? 0 : margin === 'small' ? 10 * MM_TO_PT : 20 * MM_TO_PT;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const embedded = await fileToEmbeddableImage(pdfDoc, item.file);
        const imgW = embedded.width;
        const imgH = embedded.height;

        let pageW: number;
        let pageH: number;

        if (pageSize === 'fit') {
          pageW = imgW + marginPt * 2;
          pageH = imgH + marginPt * 2;
        } else {
          const [baseW, baseH] = pageSize === 'a4' ? [595.28, 841.89] : [612, 792];
          const wantLandscape =
            orientation === 'landscape' || (orientation === 'auto' && imgW > imgH);
          pageW = wantLandscape ? baseH : baseW;
          pageH = wantLandscape ? baseW : baseH;
        }

        const page = pdfDoc.addPage([pageW, pageH]);
        const availW = Math.max(10, pageW - marginPt * 2);
        const availH = Math.max(10, pageH - marginPt * 2);
        const scale = Math.min(availW / imgW, availH / imgH);
        const drawW = imgW * scale;
        const drawH = imgH * scale;

        page.drawImage(embedded, {
          x: (pageW - drawW) / 2,
          y: (pageH - drawH) / 2,
          width: drawW,
          height: drawH,
        });

        setProgress(Math.round(((i + 1) / items.length) * 90));
      }

      const outBytes = await pdfDoc.save({ useObjectStreams: true });
      const copy = new Uint8Array(outBytes.byteLength);
      copy.set(outBytes);
      const blob = new Blob([copy.buffer], { type: 'application/pdf' });
      setResultBlob(blob);
      setProgress(100);

      recordHistory([
        {
          tool: 'image_to_pdf',
          fileLabel: `${pdfFileName} (${items.length} pages)`,
          bytesBefore: items.reduce((a, it) => a + it.file.size, 0),
          bytesAfter: blob.size,
        },
      ]);
    } catch {
      pushToast({ message: t('errors.UNKNOWN'), variant: 'error' });
    } finally {
      setBuilding(false);
    }
  };

  const handleChainToCompress = () => {
    if (!resultBlob) return;
    const pdfFile = new File([resultBlob], pdfFileName, { type: 'application/pdf' });
    setPendingFiles([pdfFile]);
    navigate('/compress-pdf');
  };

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
        ? t('imageToPdf.creating', { percent: progress })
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
          {resultBlob && (
            <section className="rounded-[var(--radius-md)] border border-primary/40 bg-primary-tint/50 p-5">
              <h2 className="text-xl font-semibold text-text">
                {pdfFileName} ·{' '}
                <span className="tabular-nums">{formatBytes(resultBlob.size, i18n.language)}</span>
              </h2>
              <p className="mt-1 text-sm text-text-muted">
                {t('compressPdf.pagesCount', { count: items.length })}
              </p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                <Button
                  variant="primary"
                  icon={<Download className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => triggerBlobDownload(resultBlob, pdfFileName)}
                >
                  {t('imageToPdf.downloadPdf')}
                </Button>
                <Button
                  variant="secondary"
                  icon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                  onClick={handleChainToCompress}
                >
                  {t('common.chainToCompressPdf')}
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
            onFiles={(f) => void addFiles(f)}
          />

          {items.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs text-text-muted">{t('imageToPdf.reorderHint')}</p>
              {items.map((item, idx) => (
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
                  <img
                    src={item.url}
                    alt={item.file.name}
                    className="h-12 w-12 shrink-0 rounded-[var(--radius-sm)] border border-border object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-text" title={item.file.name}>
                      {middleTruncate(item.file.name, 36)}
                    </p>
                    <p className="tabular-nums text-xs text-text-muted">
                      {formatBytes(item.file.size, i18n.language)}
                      {item.width > 0 ? ` · ${item.width} × ${item.height}` : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveItem(idx, idx - 1)}
                      aria-label={`${t('imageToPdf.moveUp')} ${item.file.name}`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] border border-border text-text disabled:opacity-35 hover:bg-surface-2"
                    >
                      <ArrowUp className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === items.length - 1}
                      onClick={() => moveItem(idx, idx + 1)}
                      aria-label={`${t('imageToPdf.moveDown')} ${item.file.name}`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] border border-border text-text disabled:opacity-35 hover:bg-surface-2"
                    >
                      <ArrowDown className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        URL.revokeObjectURL(item.url);
                        setItems((prev) => prev.filter((it) => it.id !== item.id));
                        setResultBlob(null);
                      }}
                      aria-label={`${t('common.remove')} ${item.file.name}`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] text-text-muted hover:bg-danger-bg hover:text-danger"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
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
          <Select<PageSizeOption>
            label={t('imageToPdf.pageSize')}
            value={pageSize}
            disabled={building}
            options={[
              { value: 'a4', label: 'A4 (210 × 297 mm)' },
              { value: 'letter', label: 'Letter (8.5 × 11 in)' },
              { value: 'fit', label: t('imageToPdf.fitToImage') },
            ]}
            onChange={setPageSize}
          />

          <Select<MarginOption>
            label={t('imageToPdf.margin')}
            value={margin}
            disabled={building}
            options={[
              { value: 'none', label: t('imageToPdf.marginNone') },
              { value: 'small', label: t('imageToPdf.marginSmall') },
              { value: 'medium', label: t('imageToPdf.marginMedium') },
            ]}
            onChange={setMargin}
          />

          {pageSize !== 'fit' && (
            <Select<OrientationOption>
              label={t('imageToPdf.orientation')}
              value={orientation}
              disabled={building}
              options={[
                { value: 'auto', label: t('imageToPdf.orientationAuto') },
                { value: 'portrait', label: t('imageToPdf.orientationPortrait') },
                { value: 'landscape', label: t('imageToPdf.orientationLandscape') },
              ]}
              onChange={setOrientation}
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
