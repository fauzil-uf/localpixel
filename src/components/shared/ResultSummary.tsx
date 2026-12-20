import { ArrowRight, CheckCircle2, Download, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatBytes, formatSavingsPercent } from '../../lib/format';
import { Button } from '../ui/Button';

interface ResultSummaryProps {
  count: number;
  totalBefore: number;
  totalAfter: number;
  showZipButton: boolean;
  onDownloadAll: () => void;
  onStartOver: () => void;
  chainLabel?: string;
  onChainNext?: () => void;
}

export function ResultSummary({
  count,
  totalBefore,
  totalAfter,
  showZipButton,
  onDownloadAll,
  onStartOver,
  chainLabel,
  onChainNext,
}: ResultSummaryProps) {
  const { t, i18n } = useTranslation();
  const savedBytes = Math.max(0, totalBefore - totalAfter);
  const pct = formatSavingsPercent(totalBefore, totalAfter);
  const ratioPct =
    totalBefore > 0 ? Math.min(100, Math.max(4, Math.round((totalAfter / totalBefore) * 100))) : 100;

  return (
    <section
      tabIndex={-1}
      className="studio-card rounded-[var(--radius-lg)] border-primary/35 p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 text-success" aria-hidden="true" />
            <h2 className="font-display text-xl font-bold tracking-tight text-text sm:text-2xl">
              {savedBytes > 0
                ? t('common.savedSummary', { amount: formatBytes(savedBytes, i18n.language) })
                : t('common.noSavingsSummary')}
            </h2>
            {pct < 0 && (
              <span className="font-mono-num inline-flex items-center rounded-full bg-success-bg px-2.5 py-0.5 text-sm font-bold text-success">
                {pct}%
              </span>
            )}
          </div>

          <p className="font-mono-num mt-1 text-xs text-text-muted sm:text-sm">
            {t('common.filesSummary', {
              count,
              before: formatBytes(totalBefore, i18n.language),
              after: formatBytes(totalAfter, i18n.language),
            })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {showZipButton && (
            <Button
              variant="primary"
              size="md"
              icon={<Download className="h-4 w-4" aria-hidden="true" />}
              onClick={onDownloadAll}
            >
              {t('common.downloadAllZip')}
            </Button>
          )}

          {chainLabel && onChainNext && (
            <Button
              variant="secondary"
              size="md"
              icon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
              onClick={onChainNext}
            >
              {chainLabel}
            </Button>
          )}

          <Button
            variant="ghost"
            size="md"
            icon={<RotateCcw className="h-4 w-4" aria-hidden="true" />}
            onClick={onStartOver}
          >
            {t('common.startOver')}
          </Button>
        </div>
      </div>

      {savedBytes > 0 && (
        <div className="mt-4 space-y-1">
          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{ width: `${ratioPct}%` }}
            />
          </div>
        </div>
      )}
    </section>
  );
}
