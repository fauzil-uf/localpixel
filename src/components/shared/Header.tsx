import { History, Monitor, Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { setAppLanguage } from '../../lib/i18n';
import { applyTheme, getSavedTheme, nextTheme, type ThemeChoice } from '../../lib/theme';
import { useAppStore } from '../../store/appStore';
import { LogoMark } from './Logo';
import { TOOLS } from './toolCatalog';

export function Header() {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const historyCount = useAppStore((s) => s.history.length);
  const [theme, setTheme] = useState<ThemeChoice>(() => getSavedTheme());

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => {
      if (getSavedTheme() === 'system') applyTheme('system');
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const handleCycleTheme = () => {
    const next = nextTheme(theme);
    setTheme(next);
    applyTheme(next);
  };

  const currentLang = i18n.language.startsWith('id') ? 'id' : 'en';
  const handleToggleLang = () => {
    setAppLanguage(currentLang === 'en' ? 'id' : 'en');
  };

  const ThemeIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor;
  const themeLabel =
    theme === 'dark'
      ? t('app.themeDark')
      : theme === 'light'
        ? t('app.themeLight')
        : t('app.themeSystem');

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-bg/92 backdrop-blur-md">
      <a href="#main-content" className="skip-link">
        {t('app.skipToContent')}
      </a>

      {/* Row 1: Studio Topbar */}
      <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 rounded-[var(--radius-sm)] py-1 text-base font-bold tracking-tight text-text no-underline"
          >
            <LogoMark size={24} />
            <span className="font-display text-[17px]">{t('app.name')}</span>
          </Link>
          <span className="hidden items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] font-medium text-text-muted sm:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
            {t('app.runsLocally')}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <Link
            to="/history"
            aria-label={t('app.navHistory')}
            title={t('app.navHistory')}
            className={`inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-sm)] border px-2.5 text-xs font-medium no-underline transition-colors ${
              location.pathname === '/history'
                ? 'border-primary/40 bg-primary-tint text-primary'
                : 'border-border bg-surface text-text-muted hover:border-border-strong hover:text-text'
            }`}
          >
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{t('app.navHistory')}</span>
            {historyCount > 0 && (
              <span className="font-mono-num rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold text-text">
                {historyCount}
              </span>
            )}
          </Link>

          <button
            type="button"
            onClick={handleToggleLang}
            aria-label={`Switch language (current ${currentLang.toUpperCase()})`}
            className="font-mono-num inline-flex h-9 min-w-10 items-center justify-center rounded-[var(--radius-sm)] border border-border bg-surface px-2.5 text-xs font-semibold text-text transition-colors hover:border-border-strong hover:bg-surface-2"
          >
            {currentLang.toUpperCase()}
          </button>

          <button
            type="button"
            onClick={handleCycleTheme}
            aria-label={themeLabel}
            title={themeLabel}
            className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] border border-border bg-surface text-text transition-colors hover:border-border-strong hover:bg-surface-2"
          >
            <ThemeIcon className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Row 2: 1-Click Quick Tool Rail (visible on all viewports, horizontally scrollable on mobile) */}
      <nav
        aria-label="Tools"
        className="border-t border-border/70 bg-surface/70"
      >
        <div className="no-scrollbar mx-auto flex max-w-[1200px] items-center gap-1.5 overflow-x-auto px-4 py-2 sm:px-6 lg:px-8">
          {TOOLS.map((tool) => {
            const Icon = tool.icon;
            const active =
              location.pathname === tool.path || location.pathname === `/id${tool.path}`;
            return (
              <Link
                key={tool.id}
                to={tool.path}
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium no-underline transition-all duration-[var(--dur-fast)] ${
                  active
                    ? 'border-border-strong bg-surface text-text shadow-xs'
                    : 'border-transparent bg-transparent text-text-muted hover:bg-surface-2 hover:text-text'
                }`}
              >
                <Icon
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: active ? tool.accentColor : undefined }}
                  aria-hidden="true"
                />
                <span>{tool.railLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </header>
  );
}
