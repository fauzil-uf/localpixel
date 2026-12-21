import {
  ArrowRight,
  ArrowUpRight,
  FileDown,
  FilePlus2,
  ImageDown,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { Dropzone } from '../../components/shared/Dropzone';
import { TOOLS } from '../../components/shared/toolCatalog';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { isImageKind, validateFiles } from '../../lib/fileValidation';
import { useAppStore } from '../../store/appStore';

type ToolFilter = 'all' | 'pdf' | 'image';

export function HomePage() {
  const { t, i18n } = useTranslation();
  const isId = i18n.language.startsWith('id');
  const navigate = useNavigate();
  const setPendingFiles = useAppStore((s) => s.setPendingFiles);
  const pushToast = useAppStore((s) => s.pushToast);

  const [mixedFiles, setMixedFiles] = useState<{ pdfs: File[]; images: File[] } | null>(null);
  const [sampleBusy, setSampleBusy] = useState<'photo' | 'pdf' | null>(null);
  const [filter, setFilter] = useState<ToolFilter>('all');

  const handleSmartDrop = async (files: File[]) => {
    const { valid, rejected, truncatedByBatchLimit } = await validateFiles(files, 'both', 0);

    if (truncatedByBatchLimit) {
      pushToast({ message: t('errors.TOO_MANY_FILES'), variant: 'warning' });
    }
    if (rejected.length > 0 && valid.length === 0) {
      pushToast({ message: t('errors.FILE_TYPE'), variant: 'error' });
      return;
    }

    const pdfs = valid.filter((v) => v.kind === 'pdf').map((v) => v.file);
    const images = valid.filter((v) => isImageKind(v.kind)).map((v) => v.file);

    if (pdfs.length > 0 && images.length === 0) {
      setPendingFiles(pdfs);
      navigate('/compress-pdf');
      return;
    }

    if (images.length > 0 && pdfs.length === 0) {
      setPendingFiles(images);
      navigate('/compress-image');
      return;
    }

    if (pdfs.length > 0 && images.length > 0) {
      setMixedFiles({ pdfs, images });
    }
  };

  const launchSample = async (kind: 'photo' | 'pdf') => {
    setSampleBusy(kind);
    try {
      const { generateSamplePdfFile, generateSamplePhotoFile } = await import(
        '../../lib/sampleGenerator'
      );
      if (kind === 'photo') {
        const file = await generateSamplePhotoFile();
        setPendingFiles([file]);
        navigate('/compress-image');
      } else {
        const file = await generateSamplePdfFile();
        setPendingFiles([file]);
        navigate('/compress-pdf');
      }
    } catch {
      pushToast({ message: t('errors.UNKNOWN'), variant: 'error' });
    } finally {
      setSampleBusy(null);
    }
  };

  const pdfToolCount = TOOLS.filter((tool) => tool.category === 'pdf').length;
  const imageToolCount = TOOLS.filter((tool) => tool.category === 'image').length;

  const filteredTools =
    filter === 'all' ? TOOLS : TOOLS.filter((tool) => tool.category === filter);

  const quickRecipes = [
    {
      title: isId ? 'Pas Foto Formal Latar Merah / Biru' : 'Formal Red / Blue ID Photo',
      meta: isId ? 'Ganti latar + ukuran 3×4 & 4×6 siap cetak' : 'Replace backdrop + 3×4 & 4×6 framing',
      tag: 'Merah · 3×4',
      to: '/background-photo',
      accent: 'var(--accent-bg-edit)',
      accentBg: 'var(--accent-bg-edit-bg)',
    },
    {
      title: isId ? 'PDF Portal / CPNS < 500 KB' : 'Portal / Job PDF < 500 KB',
      meta: isId ? 'Target cepat + fallback manual' : 'Quick target + manual fallback',
      tag: '500 KB',
      to: '/compress-pdf',
      accent: 'var(--accent-pdf)',
      accentBg: 'var(--accent-pdf-bg)',
    },
    {
      title: isId ? 'Foto Produk Ringan (WebP / JPG)' : 'Lightweight Product Photo',
      meta: isId ? 'Kompres & ubah format sekaligus' : 'Shrink & convert in one step',
      tag: 'MozJPEG · WebP',
      to: '/compress-image',
      accent: 'var(--accent-img)',
      accentBg: 'var(--accent-img-bg)',
    },
  ];

  return (
    <div className="mx-auto max-w-[1160px] px-4 py-6 sm:px-6 sm:py-9 lg:px-8">
      {/* Hero Workbench */}
      <section className="mx-auto max-w-[820px]">
        <div className="text-center">
          <h1 className="font-display text-[26px] leading-[1.18] font-bold tracking-[-0.028em] text-text sm:text-[40px] sm:leading-[1.12]">
            {t('home.headline')}
          </h1>
          <p className="mx-auto mt-2.5 max-w-[54ch] text-sm leading-relaxed text-text-muted sm:text-base">
            {t('home.subtext')}
          </p>
        </div>

        <div className="mt-5">
          <Dropzone
            accept="application/pdf,image/jpeg,image/png,image/webp,image/avif"
            acceptedMimePrefixes={['application/pdf', 'image/']}
            title={t('home.dropTitle')}
            helperText="PDF up to 100 MB · JPG, PNG, WebP, AVIF up to 50 MB"
            onFiles={(f) => void handleSmartDrop(f)}
          />
        </div>

        {/* 1-Click Instant Sample Try Bar */}
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-text-muted">
            <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            {isId ? 'Coba langsung tanpa cari file:' : 'Try instantly:'}
          </span>
          <button
            type="button"
            disabled={sampleBusy !== null}
            onClick={() => void launchSample('photo')}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border-strong bg-surface px-3 text-xs font-semibold text-text shadow-xs transition-colors hover:border-primary hover:text-primary disabled:opacity-50"
          >
            <ImageDown
              className="h-3.5 w-3.5"
              style={{ color: 'var(--accent-img)' }}
              aria-hidden="true"
            />
            <span>
              {sampleBusy === 'photo'
                ? '...'
                : isId
                  ? 'Foto sampel (1440×960)'
                  : 'Sample photo (1440×960)'}
            </span>
          </button>
          <button
            type="button"
            disabled={sampleBusy !== null}
            onClick={() => void launchSample('pdf')}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border-strong bg-surface px-3 text-xs font-semibold text-text shadow-xs transition-colors hover:border-primary hover:text-primary disabled:opacity-50"
          >
            <FileDown
              className="h-3.5 w-3.5"
              style={{ color: 'var(--accent-pdf)' }}
              aria-hidden="true"
            />
            <span>
              {sampleBusy === 'pdf'
                ? '...'
                : isId
                  ? 'PDF sampel (2 halaman)'
                  : 'Sample PDF (2 pages)'}
            </span>
          </button>
        </div>
      </section>

      {/* Categorized Studio Tool Grid */}
      <section aria-labelledby="all-tools-heading" className="mt-9 sm:mt-11">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2
            id="all-tools-heading"
            className="font-display text-lg font-bold tracking-tight text-text sm:text-xl"
          >
            {t('home.allTools')}
          </h2>

          <div
            role="tablist"
            aria-label="Filter tools by category"
            className="inline-flex items-center gap-1 rounded-full border border-border bg-surface p-1"
          >
            {(
              [
                { id: 'all', label: isId ? `Semua (${TOOLS.length})` : `All (${TOOLS.length})` },
                { id: 'pdf', label: `PDF (${pdfToolCount})` },
                { id: 'image', label: isId ? `Gambar (${imageToolCount})` : `Image (${imageToolCount})` },
              ] as const
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(tab.id)}
                  className={`h-7 rounded-full px-3 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-primary text-on-primary shadow-xs'
                      : 'text-text-muted hover:text-text'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
          {filteredTools.map((tool) => {
            const Icon = tool.icon;
            return (
              <Link
                key={tool.id}
                to={tool.path}
                className="studio-card-interactive group relative flex flex-col justify-between overflow-hidden rounded-[var(--radius-md)] p-4.5 no-underline"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="inline-flex h-10 w-10 items-center justify-center rounded-[10px]"
                      style={{
                        backgroundColor: tool.accentBg,
                        color: tool.accentColor,
                      }}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>

                    <div className="flex items-center gap-1.5">
                      <span className="font-mono-num rounded-md border border-border bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-text-muted">
                        {tool.badge}
                      </span>
                      <ArrowUpRight
                        className="h-4 w-4 text-text-muted transition-transform duration-[var(--dur-fast)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-text"
                        aria-hidden="true"
                      />
                    </div>
                  </div>

                  <h3 className="mt-3.5 font-display text-[16px] font-semibold tracking-tight text-text">
                    {t(tool.nameKey)}
                  </h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-text-muted">
                    {t(tool.shortKey)}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Quick Real-World Recipes */}
      <section aria-labelledby="recipes-heading" className="mt-9 sm:mt-11">
        <div className="flex items-center gap-2">
          <Zap className="h-4 w-4 text-primary" aria-hidden="true" />
          <h2 id="recipes-heading" className="font-display text-base font-bold text-text sm:text-lg">
            {isId ? 'Alur populer' : 'Popular workflows'}
          </h2>
        </div>

        <div className="mt-3.5 grid grid-cols-1 gap-3 md:grid-cols-3">
          {quickRecipes.map((rec) => (
            <Link
              key={rec.title}
              to={rec.to}
              className="studio-card-interactive group flex items-center justify-between gap-3 rounded-[var(--radius-md)] px-4 py-3.5 no-underline"
            >
              <div className="min-w-0">
                <span
                  className="font-mono-num inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold"
                  style={{ backgroundColor: rec.accentBg, color: rec.accent }}
                >
                  {rec.tag}
                </span>
                <p className="mt-1.5 truncate text-sm font-semibold text-text">{rec.title}</p>
                <p className="mt-0.5 truncate text-xs text-text-muted">{rec.meta}</p>
              </div>
              <ArrowRight
                className="h-4 w-4 shrink-0 text-text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                aria-hidden="true"
              />
            </Link>
          ))}
        </div>
      </section>

      {/* Mixed drop dialog */}
      <Dialog
        open={Boolean(mixedFiles)}
        onOpenChange={(open) => {
          if (!open) setMixedFiles(null);
        }}
        title={t('home.mixedDropTitle')}
        description={t('home.mixedDropBody')}
      >
        {mixedFiles && (
          <div className="space-y-2.5">
            <Button
              variant="primary"
              fullWidth
              icon={<FileDown className="h-4 w-4" aria-hidden="true" />}
              onClick={() => {
                setPendingFiles(mixedFiles.pdfs);
                setMixedFiles(null);
                navigate('/compress-pdf');
              }}
            >
              {t('home.openPdfCompress', { count: mixedFiles.pdfs.length })}
            </Button>
            <Button
              variant="secondary"
              fullWidth
              icon={<ImageDown className="h-4 w-4" aria-hidden="true" />}
              onClick={() => {
                setPendingFiles(mixedFiles.images);
                setMixedFiles(null);
                navigate('/compress-image');
              }}
            >
              {t('home.openImageCompress', { count: mixedFiles.images.length })}
            </Button>
            <Button
              variant="secondary"
              fullWidth
              icon={<FilePlus2 className="h-4 w-4" aria-hidden="true" />}
              onClick={() => {
                setPendingFiles(mixedFiles.images);
                setMixedFiles(null);
                navigate('/image-to-pdf');
              }}
            >
              {t('home.openImageToPdf', { count: mixedFiles.images.length })}
            </Button>
          </div>
        )}
      </Dialog>
    </div>
  );
}
