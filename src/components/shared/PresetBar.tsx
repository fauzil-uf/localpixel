import { BookmarkPlus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ToolId } from '../../lib/localStore';
import { useAppStore } from '../../store/appStore';
import { useAuthStore } from '../../store/authStore';
import { Button } from '../ui/Button';

interface PresetBarProps {
  tool: ToolId;
  currentSettings: Record<string, unknown>;
  onApply: (settings: Record<string, unknown>) => void;
  disabled?: boolean;
}

export function PresetBar({ tool, currentSettings, onApply, disabled = false }: PresetBarProps) {
  const { t } = useTranslation();
  const presets = useAppStore((s) => s.presets);
  const pushToast = useAppStore((s) => s.pushToast);
  const syncAddPreset = useAuthStore((s) => s.syncAddPreset);
  const syncDeletePreset = useAuthStore((s) => s.syncDeletePreset);

  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [name, setName] = useState('');

  const toolPresets = presets.filter((p) => p.tool === tool);

  const handleSave = async () => {
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    const ok = await syncAddPreset(tool, name, currentSettings);
    setSubmitting(false);
    if (ok) {
      pushToast({ message: `Saved preset "${name.trim()}"`, variant: 'success' });
      setName('');
      setSaving(false);
    } else {
      pushToast({ message: 'Maximum 20 presets reached.', variant: 'warning' });
    }
  };

  return (
    <div className="space-y-2 border-t border-border pt-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-text-muted">{t('common.savedPresets')}</span>
        <button
          type="button"
          disabled={disabled}
          onClick={() => setSaving((v) => !v)}
          className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-xs font-medium text-primary hover:bg-primary-tint disabled:opacity-50"
        >
          <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('common.savePreset')}</span>
        </button>
      </div>

      {saving && (
        <div className="flex gap-1.5">
          <input
            type="text"
            maxLength={40}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleSave();
            }}
            placeholder={t('common.presetNamePlaceholder')}
            className="h-9 min-w-0 flex-1 rounded-[var(--radius-sm)] border border-border-strong bg-surface px-2.5 text-xs text-text"
          />
          <Button
            size="sm"
            variant="secondary"
            loading={submitting}
            onClick={() => void handleSave()}
            disabled={!name.trim() || submitting}
          >
            {t('common.save')}
          </Button>
        </div>
      )}

      {toolPresets.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {toolPresets.map((preset) => (
            <div
              key={preset.id}
              className="inline-flex items-center overflow-hidden rounded-full border border-border-strong bg-surface text-xs"
            >
              <button
                type="button"
                disabled={disabled}
                onClick={() => onApply(preset.settings)}
                className="px-2.5 py-1 font-medium text-text hover:bg-surface-2 disabled:opacity-50"
              >
                {preset.name}
              </button>
              <button
                type="button"
                aria-label={`Delete preset ${preset.name}`}
                onClick={() => void syncDeletePreset(preset.id)}
                className="inline-flex h-6 w-6 items-center justify-center border-l border-border text-text-muted hover:bg-danger-bg hover:text-danger"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
