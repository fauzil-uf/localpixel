import { X } from 'lucide-react';
import { useId } from 'react';

interface FileNameInputProps {
  label: string;
  value: string;
  placeholder: string;
  extension?: string;
  helper?: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}

export function FileNameInput({
  label,
  value,
  placeholder,
  extension,
  helper,
  disabled = false,
  onChange,
}: FileNameInputProps) {
  const id = useId();
  const helperId = helper ? `${id}-helper` : undefined;
  const cleanExt = extension ? `.${extension.replace(/^\.+/, '')}` : '';

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-text">
        {label}
      </label>
      <div className="flex h-10 items-center overflow-hidden rounded-[var(--radius-sm)] border border-border-strong bg-surface transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
        <input
          id={id}
          type="text"
          maxLength={100}
          value={value}
          disabled={disabled}
          placeholder={placeholder}
          aria-describedby={helperId}
          onChange={(e) => onChange(e.target.value)}
          className="h-full min-w-0 flex-1 bg-transparent px-3 text-sm text-text placeholder:text-text-muted/70 focus:outline-none disabled:opacity-50"
        />
        {value && !disabled && (
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label={`Clear ${label}`}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-text-muted hover:bg-surface-2 hover:text-text"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
        {cleanExt && (
          <span className="font-mono-num flex h-full shrink-0 items-center border-l border-border bg-surface-2 px-2.5 text-xs font-semibold text-text-muted">
            {cleanExt}
          </span>
        )}
      </div>
      {helper && (
        <p id={helperId} className="text-xs text-text-muted">
          {helper}
        </p>
      )}
    </div>
  );
}
