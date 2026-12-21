import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { LogoMark } from './Logo';

export function Footer() {
  const { t } = useTranslation();

  return (
    <footer className="mt-12 border-t border-border bg-surface/60">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-3 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <div className="flex items-center gap-2.5">
          <LogoMark size={18} />
          <span className="font-display text-sm font-semibold text-text">{t('app.name')}</span>
          <span className="text-border-strong" aria-hidden="true">
            ·
          </span>
          <span className="text-xs text-text-muted">{t('app.runsLocally')}</span>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-text-muted">
          <Link to="/compress-pdf" className="no-underline hover:text-text">
            {t('tools.compressPdf.name')}
          </Link>
          <Link to="/compress-image" className="no-underline hover:text-text">
            {t('tools.compressImage.name')}
          </Link>
          <Link to="/background-photo" className="no-underline hover:text-text">
            {t('tools.bgPhoto.name')}
          </Link>
          <Link to="/merge-pdf" className="no-underline hover:text-text">
            {t('tools.mergePdf.name')}
          </Link>
          <Link to="/history" className="no-underline hover:text-text">
            {t('app.navHistory')}
          </Link>
          <Link to="/account" className="no-underline hover:text-text">
            {t('account.shortLabel')}
          </Link>
        </div>
      </div>
    </footer>
  );
}
