import * as Tabs from '@radix-ui/react-tabs';
import {
  CalendarPlus,
  Cloud,
  Download,
  LogOut,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { TOOLS } from '../../components/shared/toolCatalog';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { CLOUD_LIMITS, downloadSavedFile } from '../../lib/cloudLibrary';
import { formatBytes, formatSavingsPercent } from '../../lib/format';
import { useAppStore } from '../../store/appStore';
import { useAuthStore } from '../../store/authStore';

function daysUntil(iso: string): number {
  const diff = new Date(iso).getTime() - Date.now();
  return Math.max(0, Math.ceil(diff / 86_400_000));
}

export function AccountPage() {
  const { t, i18n } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const configured = useAuthStore((s) => s.configured);
  const loading = useAuthStore((s) => s.loading);
  const libraryLoading = useAuthStore((s) => s.libraryLoading);
  const savedFiles = useAuthStore((s) => s.savedFiles);
  const setAuthDialogOpen = useAuthStore((s) => s.setAuthDialogOpen);
  const ensureAuthInitialized = useAuthStore((s) => s.ensureAuthInitialized);
  const refreshCloudData = useAuthStore((s) => s.refreshCloudData);
  const signOut = useAuthStore((s) => s.signOut);
  const extendFile = useAuthStore((s) => s.extendFile);
  const removeSavedFile = useAuthStore((s) => s.removeSavedFile);
  const syncDeletePreset = useAuthStore((s) => s.syncDeletePreset);
  const syncClearHistory = useAuthStore((s) => s.syncClearHistory);
  const deleteEverything = useAuthStore((s) => s.deleteEverything);

  const presets = useAppStore((s) => s.presets);
  const history = useAppStore((s) => s.history);
  const pushToast = useAppStore((s) => s.pushToast);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAll, setDeletingAll] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    void ensureAuthInitialized();
  }, [ensureAuthInitialized]);

  const toolMap = new Map(TOOLS.map((item) => [item.id, item]));
  const usedBytes = savedFiles.reduce((acc, f) => acc + f.sizeBytes, 0);
  const usagePct = Math.min(100, Math.round((usedBytes / CLOUD_LIMITS.MAX_USER_BYTES) * 100));
  const over80 = usagePct >= 80;

  if (!user) {
    return (
      <div className="mx-auto max-w-[680px] px-4 py-12 sm:px-6 lg:px-8">
        <div className="studio-card rounded-[var(--radius-lg)] p-7 text-center">
          <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-[14px] bg-primary-tint text-primary">
            <Cloud className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="mt-4 font-display text-2xl font-bold text-text">
            {t('account.title')}
          </h1>
          <p className="mx-auto mt-2 max-w-[46ch] text-sm text-text-muted">
            {t('account.signedOutDesc')}
          </p>

          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <Button
              variant="primary"
              loading={loading}
              onClick={() => setAuthDialogOpen(true)}
            >
              {configured ? t('auth.signInButton') : t('account.setupSupabaseBtn')}
            </Button>
            <Link
              to="/"
              className="inline-flex h-11 items-center rounded-[var(--radius-sm)] border border-border-strong bg-surface px-4 text-sm font-medium text-text no-underline hover:bg-surface-2"
            >
              {t('home.allTools')}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const handleDeleteAll = async () => {
    if (deleteConfirmText !== 'DELETE') return;
    setDeletingAll(true);
    const res = await deleteEverything();
    setDeletingAll(false);
    if (res.ok) {
      setDeleteDialogOpen(false);
      setDeleteConfirmText('');
      pushToast({ message: t('account.deletedAllSuccess'), variant: 'success' });
    } else {
      pushToast({ message: res.error ?? t('errors.UNKNOWN'), variant: 'error' });
    }
  };

  return (
    <div className="mx-auto max-w-[960px] px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] leading-9 font-bold tracking-tight text-text">
            {t('account.title')}
          </h1>
          <p className="mt-1 text-sm text-text-muted">{user.email}</p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            loading={libraryLoading}
            icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => void refreshCloudData()}
          >
            {t('account.syncNow')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={<LogOut className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => void signOut()}
          >
            {t('auth.signOut')}
          </Button>
        </div>
      </div>

      {/* 25 MB Library Usage Meter */}
      <section className="studio-card mt-6 rounded-[var(--radius-md)] p-4">
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="font-semibold text-text">
            {t('account.libraryMeter', {
              used: formatBytes(usedBytes, i18n.language),
              max: '25 MB',
            })}
          </span>
          <span
            className={`font-mono-num text-xs font-semibold ${over80 ? 'text-warning' : 'text-text-muted'}`}
          >
            {usagePct}%
          </span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
          <div
            className={`h-full rounded-full transition-all duration-300 ${over80 ? 'bg-warning' : 'bg-primary'}`}
            style={{ width: `${Math.max(usagePct, usedBytes > 0 ? 3 : 0)}%` }}
          />
        </div>
      </section>

      {/* Tabs: Saved Files / Presets / History */}
      <Tabs.Root defaultValue="saved" className="mt-6">
        <Tabs.List className="inline-flex gap-1 rounded-[var(--radius-sm)] border border-border bg-surface p-1">
          <Tabs.Trigger
            value="saved"
            className="h-9 rounded-[6px] px-3.5 text-sm font-medium text-text-muted data-[state=active]:bg-primary data-[state=active]:text-on-primary"
          >
            {t('account.tabSaved')} ({savedFiles.length})
          </Tabs.Trigger>
          <Tabs.Trigger
            value="presets"
            className="h-9 rounded-[6px] px-3.5 text-sm font-medium text-text-muted data-[state=active]:bg-primary data-[state=active]:text-on-primary"
          >
            {t('account.tabPresets')} ({presets.length})
          </Tabs.Trigger>
          <Tabs.Trigger
            value="history"
            className="h-9 rounded-[6px] px-3.5 text-sm font-medium text-text-muted data-[state=active]:bg-primary data-[state=active]:text-on-primary"
          >
            {t('account.tabHistory')} ({history.length})
          </Tabs.Trigger>
        </Tabs.List>

        <Tabs.Content value="saved" className="mt-4">
          {savedFiles.length === 0 ? (
            <div className="studio-card rounded-[var(--radius-md)] p-8 text-center text-sm text-text-muted">
              {t('account.emptySaved')}
            </div>
          ) : (
            <div className="studio-card divide-y divide-border overflow-hidden rounded-[var(--radius-md)]">
              {savedFiles.map((file) => {
                const days = daysUntil(file.expiresAt);
                const busy = busyId === file.id;
                return (
                  <div
                    key={file.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-text">{file.fileName}</p>
                      <p className="font-mono-num mt-0.5 text-xs text-text-muted">
                        {formatBytes(file.sizeBytes, i18n.language)} ·{' '}
                        {t('account.expiresInDays', { days })}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        icon={<CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={async () => {
                          setBusyId(file.id);
                          const ok = await extendFile(file.id);
                          setBusyId(null);
                          if (ok) {
                            pushToast({ message: t('account.extendedNotice'), variant: 'success' });
                          }
                        }}
                      >
                        {t('account.extend7Days')}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={async () => {
                          setBusyId(file.id);
                          const ok = await downloadSavedFile(file.path, file.fileName);
                          setBusyId(null);
                          if (!ok) {
                            pushToast({ message: t('errors.UNKNOWN'), variant: 'error' });
                          }
                        }}
                      >
                        {t('common.download')}
                      </Button>
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={`Delete ${file.fileName}`}
                        onClick={async () => {
                          setBusyId(file.id);
                          await removeSavedFile(file.id, file.path);
                          setBusyId(null);
                        }}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] text-text-muted hover:bg-danger-bg hover:text-danger disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Tabs.Content>

        <Tabs.Content value="presets" className="mt-4">
          {presets.length === 0 ? (
            <div className="studio-card rounded-[var(--radius-md)] p-8 text-center text-sm text-text-muted">
              {t('account.emptyPresets')}
            </div>
          ) : (
            <div className="studio-card divide-y divide-border overflow-hidden rounded-[var(--radius-md)]">
              {presets.map((preset) => {
                const meta = toolMap.get(preset.tool);
                return (
                  <div
                    key={preset.id}
                    className="flex items-center justify-between gap-3 px-4 py-3.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {meta && (
                          <Link
                            to={meta.path}
                            className="rounded-full px-2.5 py-0.5 text-xs font-semibold no-underline"
                            style={{ backgroundColor: meta.accentBg, color: meta.accentColor }}
                          >
                            {t(meta.nameKey)}
                          </Link>
                        )}
                        <span className="truncate text-sm font-semibold text-text">
                          {preset.name}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete preset ${preset.name}`}
                      onClick={() => void syncDeletePreset(preset.id)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] text-text-muted hover:bg-danger-bg hover:text-danger"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </Tabs.Content>

        <Tabs.Content value="history" className="mt-4 space-y-3">
          {history.length > 0 && (
            <div className="flex justify-end">
              <Button variant="secondary" size="sm" onClick={() => void syncClearHistory()}>
                {t('history.clear')}
              </Button>
            </div>
          )}
          {history.length === 0 ? (
            <div className="studio-card rounded-[var(--radius-md)] p-8 text-center text-sm text-text-muted">
              {t('history.empty')}
            </div>
          ) : (
            <div className="studio-card divide-y divide-border overflow-hidden rounded-[var(--radius-md)]">
              {history.map((item) => {
                const meta = toolMap.get(item.tool);
                const pct = formatSavingsPercent(item.bytesBefore, item.bytesAfter);
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {meta && (
                          <span
                            className="rounded-full px-2.5 py-0.5 text-xs font-semibold"
                            style={{ backgroundColor: meta.accentBg, color: meta.accentColor }}
                          >
                            {t(meta.nameKey)}
                          </span>
                        )}
                        <span className="truncate text-sm font-medium text-text">
                          {item.fileLabel}
                        </span>
                      </div>
                    </div>
                    <div className="font-mono-num flex items-center gap-2 text-xs">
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
        </Tabs.Content>
      </Tabs.Root>

      {/* Danger Zone */}
      <section className="studio-card mt-8 rounded-[var(--radius-md)] border-danger/30 p-5">
        <h2 className="font-display text-base font-bold text-text">{t('account.dangerTitle')}</h2>
        <p className="mt-1 text-xs leading-relaxed text-text-muted">
          {t('account.dangerDesc')}
        </p>
        <div className="mt-4">
          <Button
            variant="destructive"
            size="sm"
            icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
            onClick={() => setDeleteDialogOpen(true)}
          >
            {t('account.deleteAllButton')}
          </Button>
        </div>
      </section>

      <Dialog
        open={deleteDialogOpen}
        onOpenChange={(next) => {
          setDeleteDialogOpen(next);
          if (!next) setDeleteConfirmText('');
        }}
        title={t('account.deleteAllButton')}
        description={t('account.deleteConfirmDesc')}
      >
        <div className="space-y-4">
          <input
            type="text"
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            placeholder="DELETE"
            className="font-mono-num h-11 w-full rounded-[var(--radius-sm)] border border-border-strong bg-surface px-3 text-sm text-text"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDeleteDialogOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="destructive"
              loading={deletingAll}
              disabled={deleteConfirmText !== 'DELETE'}
              onClick={() => void handleDeleteAll()}
            >
              {t('account.deleteAllButton')}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
