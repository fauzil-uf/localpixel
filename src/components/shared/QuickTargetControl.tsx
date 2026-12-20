import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

export interface TargetSizeConfig {
  enabled: boolean;
  value: number;
  unit: 'KB' | 'MB';
}

const QUICK_CHIPS: Array<{
  label: string;
  hintEn: string;
  hintId: string;
  value: number;
  unit: 'KB' | 'MB';
}> = [
  { label: '200 KB', hintEn: 'ID / Photo', hintId: 'Pas foto', value: 200, unit: 'KB' },
  { label: '500 KB', hintEn: 'Portal', hintId: 'CPNS / Portal', value: 500, unit: 'KB' },
  { label: '1 MB', hintEn: 'Document', hintId: 'Dokumen', value: 1, unit: 'MB' },
  { label: '2 MB', hintEn: 'Scan', hintId: 'Scan / Email', value: 2, unit: 'MB' },
];

export function targetConfigToBytes(cfg: TargetSizeConfig): number {
  const multiplier = cfg.unit === 'MB' ? 1024 * 1024 : 1024;
  return Math.max(10 * 1024, Math.round(cfg.value * multiplier));
}

interface QuickTargetControlProps {
  value: TargetSizeConfig;
  onChange: (next: TargetSizeConfig) => void;
  disabled?: boolean;
  alreadySmallerWarning?: boolean;
}

export function QuickTargetControl({
  value,
  onChange,
  disabled = false,
  alreadySmallerWarning = false,
}: QuickTargetControlProps) {
  const { t, i18n } = useTranslation();
  const isId = i18n.language.startsWith('id');
  const inputId = useId();
  const [draft, setDraft] = useState(String(value.value));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(String(value.value));
  }, [value.value, value.unit]);

  const commitManual = () => {
    const parsed = Number(draft.replace(',', '.'));
    const minVal = value.unit === 'MB' ? 0.05 : 10;
    if (!Number.isFinite(parsed) || parsed < minVal) {
      setError(`Minimum ${minVal} ${value.unit}`);
      return;
    }
    setError(null);
    onChange({ ...value, value: parsed });
  };

  return (
    <div className="space-y-3 rounded-[var(--radius-md)] border border-border bg-surface-2/70 p-3.5">
      <div>
        <span className="block text-xs font-semibold text-text-muted">
          {t('common.quickTargets')}
        </span>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {QUICK_CHIPS.map((chip) => {
            const active = value.value === chip.value && value.unit === chip.unit;
            return (
              <button
                key={chip.label}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                onClick={() => {
                  setError(null);
                  onChange({ enabled: true, value: chip.value, unit: chip.unit });
                }}
                className={`flex flex-col items-start rounded-[10px] border px-3 py-2 text-left transition-all disabled:opacity-50 ${
                  active
                    ? 'border-primary bg-primary-tint text-primary shadow-xs'
                    : 'border-border-strong bg-surface text-text hover:border-text-muted'
                }`}
              >
                <span className="font-mono-num text-sm font-bold leading-tight">{chip.label}</span>
                <span className="mt-0.5 text-[11px] text-text-muted">
                  {isId ? chip.hintId : chip.hintEn}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1.5 border-t border-border pt-3">
        <label htmlFor={inputId} className="block text-xs font-semibold text-text-muted">
          {t('common.customTarget')}
        </label>
        <div className="flex gap-2">
          <input
            id={inputId}
            type="text"
            inputMode="decimal"
            value={draft}
            disabled={disabled}
            aria-invalid={Boolean(error)}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitManual}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitManual();
            }}
            className="font-mono-num h-10 min-w-0 flex-1 rounded-[var(--radius-sm)] border border-border-strong bg-surface px-3 text-sm font-semibold text-text disabled:opacity-50"
          />
          <select
            aria-label="Target size unit"
            value={value.unit}
            disabled={disabled}
            onChange={(e) => {
              const unit = e.target.value as 'KB' | 'MB';
              const nextVal =
                unit === 'MB'
                  ? Math.max(0.1, Number((value.value / 1024).toFixed(2)))
                  : Math.max(10, Math.round(value.value * 1024));
              setError(null);
              onChange({ enabled: true, value: nextVal, unit });
            }}
            className="font-mono-num h-10 w-20 rounded-[var(--radius-sm)] border border-border-strong bg-surface px-2 text-sm font-semibold text-text disabled:opacity-50"
          >
            <option value="KB">KB</option>
            <option value="MB">MB</option>
          </select>
        </div>
        {error && <p className="text-xs font-medium text-danger">{error}</p>}
        {alreadySmallerWarning && !error && (
          <p className="text-xs font-medium text-warning">{t('common.targetAlreadySmaller')}</p>
        )}
        <p className="text-[11px] leading-relaxed text-text-muted">{t('common.targetHelper')}</p>
      </div>
    </div>
  );
}
