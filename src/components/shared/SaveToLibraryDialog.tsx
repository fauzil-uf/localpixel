import { CloudUpload } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatBytes } from '../../lib/format';
import { useAuthStore } from '../../store/authStore';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';

export function SaveToLibraryDialog() {
  const { t, i18n } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const consentAccepted = useAuthStore((s) => s.consentAccepted);
  const pendingSave = useAuthStore((s) => s.pendingSave);
  const cancelPendingSave = useAuthStore((s) => s.cancelPendingSave);
  const confirmConsentAndSave = useAuthStore((s) => s.confirmConsentAndSave);
  const [saving, setSaving] = useState(false);

  const open = Boolean(user && pendingSave && !consentAccepted);

  const handleConfirm = async () => {
    setSaving(true);
    try {
      await confirmConsentAndSave();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !saving) cancelPendingSave();
      }}
      title={t('account.consentTitle')}
      description={t('account.consentSubtitle')}
    >
      {pendingSave && (
        <div className="space-y-4">
          <div className="rounded-[var(--radius-md)] border border-border bg-surface-2 p-3.5 text-xs leading-relaxed text-text-muted">
            <p className="font-semibold text-text">
              {pendingSave.fileName} ({formatBytes(pendingSave.blob.size, i18n.language)})
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-4">
              <li>{t('account.consentBullet1')}</li>
              <li>{t('account.consentBullet2')}</li>
              <li>{t('account.consentBullet3')}</li>
            </ul>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" disabled={saving} onClick={cancelPendingSave}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              loading={saving}
              icon={<CloudUpload className="h-4 w-4" aria-hidden="true" />}
              onClick={() => void handleConfirm()}
            >
              {t('account.consentConfirm')}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
