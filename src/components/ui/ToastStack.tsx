import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useAppStore } from '../../store/appStore';

export function ToastStack() {
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);
  const announcement = useAppStore((s) => s.announcement);

  return (
    <>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {toasts.length > 0 && (
        <div
          className="pointer-events-none fixed inset-x-4 bottom-24 z-50 flex flex-col items-center gap-2 lg:bottom-6"
          aria-live="polite"
        >
          {toasts.map((toast) => {
            const tone =
              toast.variant === 'error'
                ? 'border-danger/40 bg-danger-bg text-danger'
                : toast.variant === 'warning'
                  ? 'border-warning/40 bg-warning-bg text-warning'
                  : toast.variant === 'success'
                    ? 'border-success/40 bg-success-bg text-success'
                    : 'border-border-strong bg-surface text-text';

            const Icon =
              toast.variant === 'error' || toast.variant === 'warning'
                ? AlertCircle
                : toast.variant === 'success'
                  ? CheckCircle2
                  : Info;

            return (
              <div
                key={toast.id}
                role="status"
                className={`pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-[var(--radius-md)] border px-4 py-3 text-sm font-medium shadow-overlay ${tone}`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1">{toast.message}</span>
                {toast.actionLabel && toast.onAction && (
                  <button
                    type="button"
                    onClick={() => {
                      toast.onAction?.();
                      dismissToast(toast.id);
                    }}
                    className="shrink-0 rounded px-2 py-1 text-xs font-semibold underline underline-offset-2 hover:opacity-80"
                  >
                    {toast.actionLabel}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  aria-label="Dismiss notification"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded hover:bg-black/5"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
