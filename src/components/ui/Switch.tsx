import * as RadixSwitch from '@radix-ui/react-switch';
import { useId } from 'react';

interface SwitchProps {
  label: string;
  description?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
}

export function Switch({
  label,
  description,
  checked,
  onCheckedChange,
  disabled = false,
}: SwitchProps) {
  const id = useId();
  const descId = description ? `${id}-desc` : undefined;

  return (
    <div className="flex items-start justify-between gap-3 py-1">
      <div className="min-w-0">
        <label
          htmlFor={id}
          className={`block text-sm font-medium text-text ${disabled ? 'opacity-50' : 'cursor-pointer'}`}
        >
          {label}
        </label>
        {description && (
          <p id={descId} className="mt-0.5 text-xs leading-relaxed text-text-muted">
            {description}
          </p>
        )}
      </div>
      <RadixSwitch.Root
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        aria-describedby={descId}
        className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-border-strong bg-surface-2 transition-colors duration-[var(--dur-fast)] ease-[var(--ease)] data-[state=checked]:border-primary data-[state=checked]:bg-primary disabled:opacity-50"
      >
        <RadixSwitch.Thumb className="block h-4 w-4 translate-x-1 rounded-full bg-surface shadow-sm transition-transform duration-[var(--dur-fast)] ease-[var(--ease)] data-[state=checked]:translate-x-5" />
      </RadixSwitch.Root>
    </div>
  );
}
