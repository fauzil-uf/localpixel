import { useId } from 'react';

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

interface SelectProps<T extends string> {
  label: string;
  value: T;
  options: Array<SelectOption<T>>;
  onChange: (value: T) => void;
  helper?: string;
  disabled?: boolean;
}

export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
  helper,
  disabled = false,
}: SelectProps<T>) {
  const id = useId();
  const helperId = helper ? `${id}-helper` : undefined;

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-text">
        {label}
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        aria-describedby={helperId}
        onChange={(e) => onChange(e.target.value as T)}
        className="h-11 w-full rounded-[var(--radius-sm)] border border-border-strong bg-surface px-3 text-sm text-text transition-colors duration-[var(--dur-fast)] hover:border-text-muted disabled:opacity-50"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {helper && (
        <p id={helperId} className="text-xs text-text-muted">
          {helper}
        </p>
      )}
    </div>
  );
}
