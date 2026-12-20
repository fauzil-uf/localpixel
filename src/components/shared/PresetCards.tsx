import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export type CompressionPreset = 'light' | 'balanced' | 'strong';

interface PresetCardsProps {
  value: CompressionPreset | 'custom';
  onChange: (preset: CompressionPreset) => void;
  disabled?: boolean;
}

const PRESETS: Array<{
  id: CompressionPreset;
  labelKey: string;
  descKey: string;
}> = [
  { id: 'light', labelKey: 'common.presetLight', descKey: 'common.presetLightDesc' },
  { id: 'balanced', labelKey: 'common.presetBalanced', descKey: 'common.presetBalancedDesc' },
  { id: 'strong', labelKey: 'common.presetStrong', descKey: 'common.presetStrongDesc' },
];

export function PresetCards({ value, onChange, disabled = false }: PresetCardsProps) {
  const { t } = useTranslation();

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-text">{t('common.preset')}</span>
        {value === 'custom' && (
          <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-medium text-text-muted">
            {t('common.presetCustom')}
          </span>
        )}
      </div>

      <div role="radiogroup" aria-label={t('common.preset')} className="space-y-2">
        {PRESETS.map((preset) => {
          const selected = value === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              onClick={() => onChange(preset.id)}
              className={`flex w-full items-start justify-between gap-3 rounded-[var(--radius-md)] border p-3 text-left transition-colors duration-[var(--dur-fast)] disabled:opacity-50 ${
                selected
                  ? 'border-2 border-primary bg-primary-tint'
                  : 'border-border bg-surface hover:border-border-strong'
              }`}
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold text-text">{t(preset.labelKey)}</div>
                <div className="mt-0.5 text-xs leading-relaxed text-text-muted">
                  {t(preset.descKey)}
                </div>
              </div>
              <span
                aria-hidden="true"
                className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                  selected
                    ? 'border-primary bg-primary text-on-primary'
                    : 'border-border-strong bg-surface'
                }`}
              >
                {selected && <Check className="h-3.5 w-3.5" />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
