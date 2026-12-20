import { CheckCircle2, Cloud, Mail, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../../store/authStore';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';

export function AuthDialog() {
  const { t } = useTranslation();
  const open = useAuthStore((s) => s.authDialogOpen);
  const setOpen = useAuthStore((s) => s.setAuthDialogOpen);
  const configured = useAuthStore((s) => s.configured);
  const signInWithMagicLink = useAuthStore((s) => s.signInWithMagicLink);
  const signInWithGoogle = useAuthStore((s) => s.signInWithGoogle);

  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleClose = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      setError(null);
      setSentTo(null);
    }
  };

  const handleMagicLink = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    setError(null);
    const res = await signInWithMagicLink(email);
    setSubmitting(false);
    if (res.ok) {
      setSentTo(email.trim());
    } else {
      setError(res.error ?? t('errors.UNKNOWN'));
    }
  };

  const handleGoogle = async () => {
    setSubmitting(true);
    setError(null);
    const res = await signInWithGoogle();
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error ?? t('errors.UNKNOWN'));
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={handleClose}
      title={t('auth.signInTitle')}
      description={t('auth.signInSubtitle')}
    >
      {!configured ? (
        <div className="space-y-4">
          <div className="rounded-[var(--radius-md)] border border-border bg-surface-2 p-4 text-sm text-text">
            <div className="flex items-center gap-2 font-semibold">
              <Cloud className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>{t('auth.notConfiguredTitle')}</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-text-muted">
              {t('auth.notConfiguredBody')}
            </p>
            <ol className="mt-3 list-decimal space-y-1.5 pl-4 text-xs text-text-muted">
              <li>
                Run <code className="font-mono-num text-text">supabase/migrations/0001_init.sql</code>{' '}
                in Supabase SQL Editor.
              </li>
              <li>
                Copy <code className="font-mono-num text-text">.env.example</code> to{' '}
                <code className="font-mono-num text-text">.env.local</code> and add{' '}
                <code className="font-mono-num text-text">VITE_SUPABASE_URL</code> +{' '}
                <code className="font-mono-num text-text">VITE_SUPABASE_ANON_KEY</code>.
              </li>
              <li>Restart the dev server or rebuild.</li>
            </ol>
          </div>
          <div className="flex justify-end">
            <Button variant="secondary" onClick={() => handleClose(false)}>
              {t('common.close')}
            </Button>
          </div>
        </div>
      ) : sentTo ? (
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-[var(--radius-md)] bg-success-bg p-4 text-sm text-success">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">{t('auth.magicLinkSentTitle')}</p>
              <p className="mt-1 text-xs opacity-90">
                {t('auth.magicLinkSentBody', { email: sentTo })}
              </p>
            </div>
          </div>
          <div className="flex justify-end">
            <Button variant="secondary" onClick={() => handleClose(false)}>
              {t('common.close')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <Button
            variant="secondary"
            size="md"
            fullWidth
            disabled={submitting}
            onClick={() => void handleGoogle()}
          >
            {t('auth.continueGoogle')}
          </Button>

          <div className="relative flex items-center py-1">
            <div className="flex-1 border-t border-border" />
            <span className="px-3 text-xs text-text-muted">{t('auth.orEmail')}</span>
            <div className="flex-1 border-t border-border" />
          </div>

          <form onSubmit={(e) => void handleMagicLink(e)} className="space-y-3">
            <div>
              <label htmlFor="auth-email-input" className="mb-1.5 block text-sm font-medium text-text">
                {t('auth.emailLabel')}
              </label>
              <input
                id="auth-email-input"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="h-11 w-full rounded-[var(--radius-sm)] border border-border-strong bg-surface px-3 text-sm text-text"
              />
            </div>

            {error && <p className="text-xs font-medium text-danger">{error}</p>}

            <Button
              type="submit"
              variant="primary"
              size="md"
              fullWidth
              loading={submitting}
              icon={<Mail className="h-4 w-4" aria-hidden="true" />}
            >
              {t('auth.sendMagicLink')}
            </Button>
          </form>

          <p className="flex items-start gap-2 rounded-[var(--radius-sm)] bg-surface-2 p-3 text-xs leading-relaxed text-text-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span>{t('auth.optionalNote')}</span>
          </p>
        </div>
      )}
    </Dialog>
  );
}
