import * as RadixSlider from '@radix-ui/react-slider';
import { useEffect, useId, useState } from 'react';

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  helper?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  helper,
  disabled = false,
  onChange,
}: SliderProps) {
  const id = useId();
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commitDraft = () => {
    const num = Number(draft);
    if (!Number.isFinite(num)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, Math.round(num / step) * step));
    setDraft(String(clamped));
    if (clamped !== value) onChange(clamped);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium text-text">
          {label}
        </label>
        <div className="flex items-center gap-1">
          <input
            id={id}
            type="text"
            inputMode="numeric"
            value={draft}
            disabled={disabled}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitDraft();
            }}
            aria-label={label}
            className="tabular-nums h-8 w-16 rounded-[var(--radius-sm)] border border-border-strong bg-surface px-2 text-right text-sm font-medium text-text disabled:opacity-50"
          />
          {unit && <span className="text-xs font-medium text-text-muted">{unit}</span>}
        </div>
      </div>

      <RadixSlider.Root
        value={[value]}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onValueChange={(vals) => {
          if (vals[0] !== undefined) onChange(vals[0]);
        }}
        className="relative flex h-6 w-full touch-none select-none items-center disabled:opacity-50"
      >
        <RadixSlider.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-surface-2">
          <RadixSlider.Range className="absolute h-full bg-primary" />
        </RadixSlider.Track>
        <RadixSlider.Thumb
          aria-label={label}
          className="block h-5 w-5 rounded-full border-2 border-primary bg-surface transition-transform duration-[var(--dur-fast)] hover:scale-105"
        />
      </RadixSlider.Root>

      {helper && <p className="text-xs text-text-muted">{helper}</p>}
    </div>
  );
}
