import * as RadixPopover from '@radix-ui/react-popover';
import { ChevronDown, History, LayoutGrid, Monitor, Moon, Sun, User } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { setAppLanguage } from '../../lib/i18n';
import { applyTheme, getSavedTheme, nextTheme, type ThemeChoice } from '../../lib/theme';
import { useAppStore } from '../../store/appStore';
import { useAuthStore } from '../../store/authStore';
import { LogoMark } from './Logo';
import { TOOLS } from './toolCatalog';

export function Header() {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const historyCount = useAppStore((s) => s.history.length);
  const user = useAuthStore((s) => s.user);
  const setAuthDialogOpen = useAuthStore((s) => s.setAuthDialogOpen);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [desktopMoreOpen, setDesktopMoreOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeChoice>(() => getSavedTheme());

  useEffect(() => {
    setToolsOpen(false);
    setDesktopMoreOpen(false);
  }, [location.pathname]);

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

  const activeTool = TOOLS.find(
    (tool) => location.pathname === tool.path || location.pathname === `/id${tool.path}`,
  );

  const primaryNavTools = TOOLS.slice(0, 5); // Compress PDF, Compress Image, Resize, Convert, Merge PDF

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-bg/92 backdrop-blur-md">
      <a href="#main-content" className="skip-link">
        {t('app.skipToContent')}
      </a>

      <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between gap-2 px-4 sm:h-[60px] sm:px-6 lg:px-8">
        {/* Left: Brand + Active Tool Pill / Tools Switcher */}
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            to="/"
            className="inline-flex shrink-0 items-center gap-2 rounded-[var(--radius-sm)] py-1 text-base font-bold tracking-tight text-text no-underline"
          >
            <LogoMark size={24} />
            <span className="font-display text-[17px]">{t('app.name')}</span>
          </Link>

          {/* Compact Tools Switcher Popover (works cleanly on mobile/narrow preview AND desktop) */}
          <RadixPopover.Root open={toolsOpen} onOpenChange={setToolsOpen}>
            <RadixPopover.Trigger asChild>
              <button
                type="button"
                aria-expanded={toolsOpen}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-strong bg-surface px-3 text-xs font-semibold text-text shadow-xs transition-colors hover:border-primary/60 lg:hidden"
              >
                <LayoutGrid
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: activeTool?.accentColor ?? 'var(--primary)' }}
                  aria-hidden="true"
                />
                <span className="max-w-[120px] truncate">
                  {activeTool ? activeTool.railLabel : t('app.navTools')}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-text-muted transition-transform ${toolsOpen ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>
            </RadixPopover.Trigger>
            <RadixPopover.Portal>
              <RadixPopover.Content
                sideOffset={8}
                align="start"
                collisionPadding={12}
                className="z-50 w-[min(360px,calc(100vw-24px))] rounded-[var(--radius-lg)] border border-border-strong bg-surface p-2.5 shadow-overlay"
              >
                <div className="grid grid-cols-1 gap-1">
                  {TOOLS.map((tool) => {
                    const Icon = tool.icon;
                    const isActive = activeTool?.id === tool.id;
                    return (
                      <Link
                        key={tool.id}
                        to={tool.path}
                        className={`flex items-center gap-3 rounded-[10px] px-2.5 py-2 no-underline transition-colors ${
                          isActive
                            ? 'bg-primary-tint text-text'
                            : 'text-text hover:bg-surface-2'
                        }`}
                      >
                        <span
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px]"
                          style={{ backgroundColor: tool.accentBg, color: tool.accentColor }}
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold">{t(tool.nameKey)}</div>
                          <div className="truncate text-[11px] text-text-muted">
                            {tool.badge}
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </RadixPopover.Content>
            </RadixPopover.Portal>
          </RadixPopover.Root>
        </div>

        {/* Center: Clean Desktop Single-Row Tool Tabs (no clipping, no scrollbar) */}
        <nav aria-label="Tools" className="hidden items-center gap-1 lg:flex">
          {primaryNavTools.map((tool) => {
            const Icon = tool.icon;
            const active = activeTool?.id === tool.id;
            return (
              <Link
                key={tool.id}
                to={tool.path}
                className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold no-underline transition-colors ${
                  active
                    ? 'border-border-strong bg-surface text-text shadow-xs'
                    : 'border-transparent text-text-muted hover:bg-surface-2 hover:text-text'
                }`}
              >
                <Icon
                  className="h-3.5 w-3.5"
                  style={{ color: active ? tool.accentColor : undefined }}
                  aria-hidden="true"
                />
                <span>{tool.railLabel}</span>
              </Link>
            );
          })}

          <RadixPopover.Root open={desktopMoreOpen} onOpenChange={setDesktopMoreOpen}>
            <RadixPopover.Trigger asChild>
              <button
                type="button"
                className={`inline-flex h-9 items-center gap-1 rounded-full border px-3 text-xs font-semibold transition-colors ${
                  activeTool && !primaryNavTools.some((p) => p.id === activeTool.id)
                    ? 'border-border-strong bg-surface text-text shadow-xs'
                    : 'border-transparent text-text-muted hover:bg-surface-2 hover:text-text'
                }`}
              >
                <span>{currentLang === 'id' ? 'PDF Lainnya' : 'More PDF'}</span>
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </RadixPopover.Trigger>
            <RadixPopover.Portal>
              <RadixPopover.Content
                sideOffset={8}
                align="center"
                className="z-50 w-64 rounded-[var(--radius-md)] border border-border-strong bg-surface p-2 shadow-overlay"
              >
                {TOOLS.slice(5).map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <Link
                      key={tool.id}
                      to={tool.path}
                      className="flex items-center gap-3 rounded-[10px] p-2.5 text-text no-underline hover:bg-surface-2"
                    >
                      <span
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px]"
                        style={{ backgroundColor: tool.accentBg, color: tool.accentColor }}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold">{t(tool.nameKey)}</div>
                        <div className="text-[11px] text-text-muted">{tool.badge}</div>
                      </div>
                    </Link>
                  );
                })}
              </RadixPopover.Content>
            </RadixPopover.Portal>
          </RadixPopover.Root>
        </nav>

        {/* Right: History + EN/ID + Theme + Account/Sign in */}
        <div className="flex shrink-0 items-center gap-1.5">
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
            <span className="hidden xl:inline">{t('app.navHistory')}</span>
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
            className="font-mono-num inline-flex h-9 min-w-9 items-center justify-center rounded-[var(--radius-sm)] border border-border bg-surface px-2 text-xs font-semibold text-text transition-colors hover:border-border-strong hover:bg-surface-2"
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

          {user ? (
            <Link
              to="/account"
              aria-label={t('account.title')}
              title={user.email ?? t('account.title')}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-primary/40 bg-primary-tint px-2.5 text-xs font-semibold text-primary no-underline hover:brightness-95"
            >
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-on-primary">
                {(user.email?.[0] ?? 'U').toUpperCase()}
              </span>
              <span className="hidden sm:inline">{t('account.shortLabel')}</span>
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => setAuthDialogOpen(true)}
              aria-label={t('auth.signInButton')}
              title={t('auth.signInButton')}
              className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-sm)] border border-border-strong bg-surface px-2.5 text-xs font-semibold text-text transition-colors hover:border-primary hover:text-primary"
            >
              <User className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{t('auth.signInButton')}</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
