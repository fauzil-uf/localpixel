import type { ReactNode } from 'react';

interface ToolLayoutProps {
  title: string;
  subtitle: string;
  left: ReactNode;
  settings: ReactNode;
  actionButton: ReactNode;
  mobileSummary?: string;
}

export function ToolLayout({
  title,
  subtitle,
  left,
  settings,
  actionButton,
  mobileSummary,
}: ToolLayoutProps) {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6 pb-28 sm:px-6 lg:px-8 lg:py-8 lg:pb-12">
      <div className="mb-6">
        <h1 className="font-display text-2xl leading-8 font-bold tracking-[-0.02em] text-text sm:text-[28px] sm:leading-9">
          {title}
        </h1>
        <p className="mt-1 max-w-[65ch] text-sm text-text-muted sm:text-[15px]">{subtitle}</p>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_364px]">
        <div className="min-w-0 space-y-4">{left}</div>

        <aside
          aria-label="Tool settings"
          className="studio-card rounded-[var(--radius-lg)] p-5 lg:sticky lg:top-[116px]"
        >
          <div className="space-y-4">{settings}</div>
          <div className="mt-5 hidden border-t border-border pt-4 lg:block">{actionButton}</div>
        </aside>
      </div>

      {/* Mobile sticky bottom action bar */}
      <div
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 px-4 pt-3 shadow-overlay backdrop-blur-md lg:hidden"
        style={{ paddingBottom: 'calc(12px + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-3">
          {mobileSummary && (
            <span className="font-mono-num truncate text-xs font-medium text-text-muted">
              {mobileSummary}
            </span>
          )}
          <div className={mobileSummary ? 'shrink-0' : 'w-full'}>{actionButton}</div>
        </div>
      </div>
    </div>
  );
}
