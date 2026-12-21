import {
  ArrowLeft,
  ArrowRight,
  Download,
  RotateCcw,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { degrees, PDFDocument } from 'pdf-lib';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Dropzone } from '../../components/shared/Dropzone';
import { ToolLayout } from '../../components/shared/ToolLayout';
import { Button } from '../../components/ui/Button';
import { FileNameInput } from '../../components/ui/FileNameInput';
import { triggerBlobDownload } from '../../lib/download';
import { validateFiles } from '../../lib/fileValidation';
import { formatBytes, resolveCustomFileName } from '../../lib/format';
import { renderPdfAllThumbnails } from '../../lib/pdfRender';
import { useAppStore } from '../../store/appStore';

interface LoadedPdfSource {
  sourceId: string;
  file: File;
  bytes: Uint8Array;
}

interface PdfPageCard {
  uid: string;
  sourceId: string;
  fileName: string;
  pageIndex: number; // 0-based
  rotation: number; // 0, 90, 180, 270
  thumbUrl: string;
}

export function MergePdfPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const consumePendingFiles = useAppStore((s) => s.consumePendingFiles);
  const setPendingFiles = useAppStore((s) => s.setPendingFiles);
  const pushToast = useAppStore((s) => s.pushToast);
  const recordHistory = useAppStore((s) => s.recordHistory);

  const [sources, setSources] = useState<LoadedPdfSource[]>([]);
  const [pages, setPages] = useState<PdfPageCard[]>([]);
  const [initialPages, setInitialPages] = useState<PdfPageCard[]>([]);
  const [customFileName, setCustomFileName] = useState('');
  const [loading, setLoading] = useState(false);
  const [building, setBuilding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [resultBlob, setResultBlob] = useState<Blob | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  const mergedFileName = resolveCustomFileName(customFileName, 'localpixel-merged.pdf', 'pdf');

  const sourcesRef = useRef(sources);
  sourcesRef.current = sources;

  const addFiles = useCallback(
    async (incoming: File[]) => {
      const { valid, rejected, truncatedByBatchLimit } = await validateFiles(
        incoming,
        'pdf',
        sourcesRef.current.length,
      );
      if (truncatedByBatchLimit) {
        pushToast({ message: t('errors.TOO_MANY_FILES'), variant: 'warning' });
      }
      if (rejected.length > 0 && valid.length === 0) {
        pushToast({ message: t('errors.FILE_TYPE'), variant: 'error' });
        return;
      }

      if (valid.length === 0) return;
      setLoading(true);
      setResultBlob(null);

      try {
        const newSources: LoadedPdfSource[] = [];
        const newCards: PdfPageCard[] = [];

        for (const { file } of valid) {
          const buf = await file.arrayBuffer();
          const thumbs = await renderPdfAllThumbnails(buf, 200);
          const sourceId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
          newSources.push({ sourceId, file, bytes: new Uint8Array(buf) });

          for (const th of thumbs) {
            newCards.push({
              uid: `${sourceId}-p${th.pageIndex}`,
              sourceId,
              fileName: file.name,
              pageIndex: th.pageIndex,
              rotation: 0,
              thumbUrl: th.dataUrl,
            });
          }
        }

        setSources((prev) => [...prev, ...newSources]);
        setPages((prev) => [...prev, ...newCards]);
        setInitialPages((prev) => [...prev, ...newCards]);
      } catch {
        pushToast({ message: t('errors.PDF_UNREADABLE'), variant: 'error' });
      } finally {
        setLoading(false);
      }
    },
    [pushToast, t],
  );

  useEffect(() => {
    const handoff = consumePendingFiles();
    if (handoff.length > 0) void addFiles(handoff);
  }, [addFiles, consumePendingFiles]);

  const movePage = (from: number, to: number) => {
    if (to < 0 || to >= pages.length || from === to) return;
    setPages((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(from, 1);
      copy.splice(to, 0, moved);
      return copy;
    });
    setResultBlob(null);
  };

  const rotatePage = (uid: string) => {
    setPages((prev) =>
      prev.map((p) => (p.uid === uid ? { ...p, rotation: (p.rotation + 90) % 360 } : p)),
    );
    setResultBlob(null);
  };

  const deletePage = (uid: string) => {
    setPages((prev) => prev.filter((p) => p.uid !== uid));
    setResultBlob(null);
  };

  const handleBuildMerged = async () => {
    if (pages.length === 0) return;
    setBuilding(true);
    setProgress(10);
    setResultBlob(null);

    try {
      const outDoc = await PDFDocument.create();
      const loadedDocs = new Map<string, PDFDocument>();

      for (const src of sources) {
        if (pages.some((p) => p.sourceId === src.sourceId)) {
          loadedDocs.set(src.sourceId, await PDFDocument.load(src.bytes, { updateMetadata: false }));
        }
      }

      for (let i = 0; i < pages.length; i++) {
        const card = pages[i];
        const srcDoc = loadedDocs.get(card.sourceId);
        if (!srcDoc) continue;
        const [copied] = await outDoc.copyPages(srcDoc, [card.pageIndex]);
        if (card.rotation !== 0) {
          const existing = copied.getRotation().angle;
          copied.setRotation(degrees((existing + card.rotation) % 360));
        }
        outDoc.addPage(copied);
        setProgress(15 + Math.round(((i + 1) / pages.length) * 75));
      }

      const outBytes = await outDoc.save({ useObjectStreams: true });
      const copy = new Uint8Array(outBytes.byteLength);
      copy.set(outBytes);
      const blob = new Blob([copy.buffer], { type: 'application/pdf' });
      setResultBlob(blob);
      setProgress(100);

      recordHistory([
        {
          tool: 'pdf_merge',
          fileLabel: `${mergedFileName} (${pages.length} pages)`,
          bytesBefore: sources.reduce((a, s) => a + s.file.size, 0),
          bytesAfter: blob.size,
        },
      ]);
    } catch {
      pushToast({ message: t('errors.PDF_UNREADABLE'), variant: 'error' });
    } finally {
      setBuilding(false);
    }
  };

  const handleChainToCompress = () => {
    if (!resultBlob) return;
    setPendingFiles([new File([resultBlob], mergedFileName, { type: 'application/pdf' })]);
    navigate('/compress-pdf');
  };

  const actionButton = (
    <Button
      variant="primary"
      size="lg"
      fullWidth
      loading={building}
      disabled={pages.length === 0 || building || loading}
      onClick={() => void handleBuildMerged()}
    >
      {building
        ? t('mergePdf.building', { percent: progress })
        : pages.length === 0
          ? t('common.chooseToStart')
          : t('mergePdf.action', { count: pages.length })}
    </Button>
  );

  return (
    <ToolLayout
      title={t('tools.mergePdf.name')}
      subtitle={t('mergePdf.subtitle')}
      mobileSummary={pages.length > 0 ? t('mergePdf.pagesLoaded', { count: pages.length }) : undefined}
      actionButton={actionButton}
      left={
        <>
          {resultBlob && (
            <section className="rounded-[var(--radius-md)] border border-primary/40 bg-primary-tint/50 p-5">
              <h2 className="text-xl font-semibold text-text">
                {mergedFileName} ·{' '}
                <span className="tabular-nums">{formatBytes(resultBlob.size, i18n.language)}</span>
              </h2>
              <p className="mt-1 text-sm text-text-muted">
                {t('compressPdf.pagesCount', { count: pages.length })}
              </p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                <Button
                  variant="primary"
                  icon={<Download className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => triggerBlobDownload(resultBlob, mergedFileName)}
                >
                  {t('mergePdf.downloadMerged')}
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
            accept="application/pdf,.pdf"
            acceptedMimePrefixes={['application/pdf']}
            helperText={t('common.pdfLimitHint')}
            compact={sources.length > 0}
            disabled={loading || building}
            onFiles={(f) => void addFiles(f)}
          />

          {loading && (
            <div className="rounded-[var(--radius-md)] border border-border bg-surface p-6 text-center text-sm text-text-muted">
              {t('mergePdf.loadingPages')}
            </div>
          )}

          {pages.length > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {pages.map((card, idx) => (
                <div
                  key={card.uid}
                  draggable
                  onDragStart={() => setDragIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIdx !== null) movePage(dragIdx, idx);
                    setDragIdx(null);
                  }}
                  className="flex flex-col overflow-hidden rounded-[var(--radius-md)] border border-border bg-surface"
                >
                  <div className="relative flex aspect-[3/4] items-center justify-center overflow-hidden bg-surface-2 p-2">
                    <span className="tabular-nums absolute top-2 left-2 z-10 rounded bg-black/70 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                      {idx + 1}
                    </span>
                    <img
                      src={card.thumbUrl}
                      alt={`${card.fileName} page ${card.pageIndex + 1}`}
                      className="max-h-full max-w-full object-contain transition-transform duration-150"
                      style={{ transform: `rotate(${card.rotation}deg)` }}
                    />
                  </div>

                  <div className="border-t border-border p-2">
                    <p
                      className="truncate text-[11px] font-medium text-text-muted"
                      title={card.fileName}
                    >
                      {card.fileName} · p.{card.pageIndex + 1}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between gap-1">
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => movePage(idx, idx - 1)}
                          aria-label="Move page earlier"
                          className="inline-flex h-8 w-8 items-center justify-center rounded border border-border text-text disabled:opacity-35 hover:bg-surface-2"
                        >
                          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === pages.length - 1}
                          onClick={() => movePage(idx, idx + 1)}
                          aria-label="Move page later"
                          className="inline-flex h-8 w-8 items-center justify-center rounded border border-border text-text disabled:opacity-35 hover:bg-surface-2"
                        >
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => rotatePage(card.uid)}
                          aria-label={t('mergePdf.rotate')}
                          title={t('mergePdf.rotate')}
                          className="inline-flex h-8 w-8 items-center justify-center rounded border border-border text-text hover:bg-surface-2"
                        >
                          <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deletePage(card.uid)}
                          aria-label={t('mergePdf.deletePage')}
                          title={t('mergePdf.deletePage')}
                          className="inline-flex h-8 w-8 items-center justify-center rounded text-text-muted hover:bg-danger-bg hover:text-danger"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      }
      settings={
        <>
          <div className="space-y-1">
            <p className="text-sm font-medium text-text">
              {t('mergePdf.pagesLoaded', { count: pages.length })}
            </p>
            <p className="text-xs text-text-muted">
              {sources.length} PDF file(s) · Drag cards or use arrows to reorder, rotate, or delete
              pages before building.
            </p>
          </div>

          <FileNameInput
            label={t('common.outputFileName')}
            value={customFileName}
            placeholder="localpixel-merged"
            extension="pdf"
            helper={t('common.outputFileNameHelper')}
            disabled={building}
            onChange={setCustomFileName}
          />

          {sources.length > 0 && (
            <div className="space-y-2 border-t border-border pt-3">
              {pages.length < initialPages.length && (
                <Button
                  variant="secondary"
                  size="sm"
                  fullWidth
                  icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => {
                    setPages(initialPages);
                    setResultBlob(null);
                  }}
                >
                  {t('mergePdf.restoreAll')}
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                fullWidth
                onClick={() => {
                  setSources([]);
                  setPages([]);
                  setInitialPages([]);
                  setCustomFileName('');
                  setResultBlob(null);
                }}
              >
                {t('common.startOver')}
              </Button>
            </div>
          )}
        </>
      }
    />
  );
}
