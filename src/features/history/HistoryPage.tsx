import { Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { TOOLS } from '../../components/shared/toolCatalog';
import { Button } from '../../components/ui/Button';
import { formatBytes, formatSavingsPercent } from '../../lib/format';
import { useAppStore } from '../../store/appStore';
import { useAuthStore } from '../../store/authStore';

export function HistoryPage() {
  const { t, i18n } = useTranslation();
  const history = useAppStore((s) => s.history);
  const clearHistory = useAuthStore((s) => s.syncClearHistory);

  const toolMap = new Map(TOOLS.map((item) => [item.id, item]));

  return (
    <div className="mx-auto max-w-[920px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-9 font-semibold tracking-tight text-text">
            {t('history.title')}
          </h1>
          <p className="mt-1 text-sm text-text-muted">{t('history.subtitle')}</p>
        </div>
        {history.length > 0 && (
          <Button
            variant="destructive"
            size="sm"
            icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
            onClick={clearHistory}
          >
            {t('history.clear')}
          </Button>
        )}
      </div>

      <div className="mt-6">
        {history.length === 0 ? (
          <div className="studio-card rounded-[var(--radius-md)] p-8 text-center">
            <p className="text-sm text-text-muted">{t('history.empty')}</p>
          </div>
        ) : (
          <div className="studio-card divide-y divide-border overflow-hidden rounded-[var(--radius-md)]">
            {history.map((item) => {
              const meta = toolMap.get(item.tool);
              const pct = formatSavingsPercent(item.bytesBefore, item.bytesAfter);
              const dateStr = new Intl.DateTimeFormat(i18n.language, {
                dateStyle: 'medium',
                timeStyle: 'short',
              }).format(new Date(item.createdAt));

              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {meta && (
                        <Link
                          to={meta.path}
                          className="rounded-full px-2.5 py-0.5 text-xs font-semibold no-underline hover:underline"
                          style={{
                            backgroundColor: meta.accentBg,
                            color: meta.accentColor,
                          }}
                        >
                          {t(meta.nameKey)}
                        </Link>
                      )}
                      <span className="truncate text-sm font-medium text-text">
                        {item.fileLabel}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-text-muted">{dateStr}</p>
                  </div>

                  <div className="font-mono-num flex items-center gap-2 text-xs font-medium">
                    <span className="text-text-muted">
                      {formatBytes(item.bytesBefore, i18n.language)} →{' '}
                      <strong className="text-text">
                        {formatBytes(item.bytesAfter, i18n.language)}
                      </strong>
                    </span>
                    {pct < 0 && (
                      <span className="rounded-full bg-success-bg px-2 py-0.5 font-bold text-success">
                        {pct}%
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
