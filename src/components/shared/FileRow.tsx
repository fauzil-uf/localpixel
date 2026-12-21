import {
  AlertCircle,
  Check,
  CheckCircle2,
  CloudUpload,
  Download,
  Eye,
  FileText,
  Image as ImageIcon,
  Pencil,
  RotateCcw,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  formatBytes,
  formatSavingsPercent,
  middleTruncate,
  resolveCustomFileName,
  splitFileName,
} from '../../lib/format';

export type JobStatus = 'queued' | 'processing' | 'done' | 'failed';

export interface FileJobItem {
  id: string;
  file: File;
  thumbnailUrl?: string;
  metaText: string;
  status: JobStatus;
  progress: number;
  resultBlob?: Blob;
  resultUrl?: string;
  outputName?: string;
  resultMeta?: string;
  noSavings?: boolean;
  notice?: string;
  error?: string;
  qualityPassed?: boolean;
}

interface FileRowProps {
  item: FileJobItem;
  canCompare?: boolean;
  isComparing?: boolean;
  onCompare?: (item: FileJobItem) => void;
  onDownload?: (item: FileJobItem) => void;
  onSaveToLibrary?: (item: FileJobItem) => void;
  onRenameOutput?: (item: FileJobItem, nextOutputName: string) => void;
  onRemove: (item: FileJobItem) => void;
  onRetry?: (item: FileJobItem) => void;
}

export function FileRow({
  item,
  canCompare = false,
  isComparing = false,
  onCompare,
  onDownload,
  onSaveToLibrary,
  onRenameOutput,
  onRemove,
  onRetry,
}: FileRowProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const isPdf = item.file.type === 'application/pdf' || item.file.name.toLowerCase().endsWith('.pdf');
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');

  const currentOutputName = item.outputName ?? item.file.name;
  const { stem: outputStem, ext: outputExt } = splitFileName(currentOutputName);

  const startRename = () => {
    setNameDraft(outputStem);
    setEditingName(true);
  };

  const commitRename = () => {
    if (onRenameOutput) {
      const resolved = resolveCustomFileName(nameDraft, currentOutputName, outputExt);
      if (resolved !== currentOutputName) {
        onRenameOutput(item, resolved);
      }
    }
    setEditingName(false);
  };

  const savingsPct =
    item.resultBlob !== undefined
      ? formatSavingsPercent(item.file.size, item.resultBlob.size)
      : 0;

  const remainingRatio =
    item.resultBlob && item.file.size > 0
      ? Math.min(100, Math.max(4, Math.round((item.resultBlob.size / item.file.size) * 100)))
      : 100;

  return (
    <div
      className={`studio-card rounded-[var(--radius-md)] p-3.5 transition-all duration-[var(--dur-fast)] ${
        isComparing ? 'border-primary ring-1 ring-primary/30' : ''
      }`}
    >
      <div className="flex items-center gap-3.5">
        <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-[10px] border border-border bg-surface-2">
          {item.thumbnailUrl ? (
            <img
              src={item.thumbnailUrl}
              alt={item.file.name}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-text-muted">
              {isPdf ? (
                <FileText className="h-5 w-5" aria-hidden="true" />
              ) : (
                <ImageIcon className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-sm font-semibold text-text" title={item.file.name}>
              {middleTruncate(item.file.name, 38)}
            </p>
            {item.status === 'done' && item.qualityPassed && !item.noSavings && (
              <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-text-muted">
                <CheckCircle2 className="h-3 w-3 text-success" aria-hidden="true" />
                {t('common.qualityPassed')}
              </span>
            )}
          </div>

          <p className="font-mono-num mt-0.5 text-[11px] text-text-muted">
            {item.metaText}
            {item.resultMeta ? ` · ${item.resultMeta}` : ''}
          </p>

          {item.status === 'processing' && (
            <div className="mt-2 flex items-center gap-2.5">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                <div
                  className="h-full origin-left rounded-full bg-primary transition-transform duration-150 ease-[var(--ease)]"
                  style={{ transform: `scaleX(${Math.max(0.05, item.progress / 100)})` }}
                />
              </div>
              <span className="font-mono-num text-xs font-semibold text-primary">
                {Math.round(item.progress)}%
              </span>
            </div>
          )}

          {item.status === 'done' && item.resultBlob && (
            <div className="mt-2 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono-num text-xs font-medium text-text-muted">
                  {formatBytes(item.file.size, locale)} →{' '}
                  <strong className="text-text">{formatBytes(item.resultBlob.size, locale)}</strong>
                </span>
                {item.noSavings ? (
                  <span className="inline-flex items-center rounded-full bg-warning-bg px-2 py-0.5 text-[11px] font-semibold text-warning">
                    {t('common.alreadyOptimized')}
                  </span>
                ) : savingsPct < 0 ? (
                  <span className="font-mono-num inline-flex items-center rounded-full bg-success-bg px-2 py-0.5 text-[11px] font-bold text-success">
                    {savingsPct}%
                  </span>
                ) : null}
              </div>

              {!item.noSavings && savingsPct < 0 && (
                <div
                  aria-hidden="true"
                  className="h-1.5 w-full max-w-[240px] overflow-hidden rounded-full bg-surface-2"
                >
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-300"
                    style={{ width: `${remainingRatio}%` }}
                  />
                </div>
              )}

              {onRenameOutput && (
                <div className="pt-0.5">
                  {editingName ? (
                    <div className="flex max-w-[340px] items-center gap-1.5">
                      <div className="flex h-7 min-w-0 flex-1 items-center overflow-hidden rounded-[6px] border border-primary bg-surface">
                        <input
                          type="text"
                          autoFocus
                          maxLength={100}
                          value={nameDraft}
                          aria-label={t('common.outputFileName')}
                          onChange={(e) => setNameDraft(e.target.value)}
                          onBlur={commitRename}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename();
                            if (e.key === 'Escape') setEditingName(false);
                          }}
                          className="h-full min-w-0 flex-1 bg-transparent px-2 text-xs text-text focus:outline-none"
                        />
                        {outputExt && (
                          <span className="font-mono-num flex h-full shrink-0 items-center border-l border-border bg-surface-2 px-1.5 text-[11px] text-text-muted">
                            .{outputExt}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={commitRename}
                        aria-label={t('common.save')}
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] bg-primary text-on-primary"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={startRename}
                      title={t('common.renameOutput')}
                      className="group inline-flex max-w-full items-center gap-1.5 rounded-[6px] px-1.5 py-0.5 -ml-1.5 text-[11px] text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
                    >
                      <span className="font-mono-num truncate">→ {currentOutputName}</span>
                      <Pencil
                        className="h-3 w-3 shrink-0 opacity-65 group-hover:text-primary group-hover:opacity-100"
                        aria-hidden="true"
                      />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {item.notice && item.status === 'done' && (
            <p className="mt-1 text-xs text-warning">{item.notice}</p>
          )}

          {item.status === 'failed' && item.error && (
            <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-danger">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{item.error}</span>
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {item.status === 'queued' && (
            <span className="mr-1 hidden rounded-full bg-surface-2 px-2.5 py-1 text-[11px] font-medium text-text-muted sm:inline">
              {t('common.waiting')}
            </span>
          )}

          {item.status === 'done' && canCompare && onCompare && (
            <button
              type="button"
              onClick={() => onCompare(item)}
              aria-label={`${t('common.compare')} ${item.file.name}`}
              title={t('common.compare')}
              className={`inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-sm)] border px-2.5 text-xs font-medium transition-colors ${
                isComparing
                  ? 'border-primary bg-primary-tint text-primary'
                  : 'border-border-strong bg-surface text-text hover:bg-surface-2'
              }`}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{t('common.compare')}</span>
            </button>
          )}

          {item.status === 'done' && item.resultBlob && onSaveToLibrary && (
            <button
              type="button"
              onClick={() => onSaveToLibrary(item)}
              aria-label={`${t('account.saveToLibrary')} ${item.outputName ?? item.file.name}`}
              title={t('account.saveToLibrary')}
              className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] border border-border-strong bg-surface text-text-muted transition-colors hover:border-primary hover:text-primary"
            >
              <CloudUpload className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          {item.status === 'done' && item.resultBlob && onDownload && (
            <button
              type="button"
              onClick={() => onDownload(item)}
              aria-label={`${t('common.download')} ${item.outputName ?? item.file.name}`}
              title={t('common.download')}
              className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] bg-primary text-on-primary shadow-xs hover:bg-primary-hover"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          {item.status === 'failed' && onRetry && (
            <button
              type="button"
              onClick={() => onRetry(item)}
              aria-label={`${t('common.retry')} ${item.file.name}`}
              title={t('common.retry')}
              className="inline-flex h-9 items-center gap-1 rounded-[var(--radius-sm)] border border-border-strong bg-surface px-2.5 text-xs font-medium text-text hover:bg-surface-2"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('common.retry')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onRemove(item)}
            aria-label={`${t('common.remove')} ${item.file.name}`}
            title={t('common.remove')}
            className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] text-text-muted hover:bg-danger-bg hover:text-danger"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
