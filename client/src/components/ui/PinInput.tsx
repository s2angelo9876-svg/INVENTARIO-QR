import { useState, type Ref } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface PinInputProps {
  id: string;
  name?: string;
  label: string;
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  helperText?: string;
  errorId?: string;
  ariaInvalid?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  testId?: string;
}

export function PinInput({
  id,
  name = 'pin',
  label,
  value,
  onChange,
  placeholder = 'Ej. 1234…',
  required = false,
  disabled = false,
  helperText,
  errorId,
  ariaInvalid = false,
  inputRef,
  testId,
}: PinInputProps) {
  const [visible, setVisible] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 4);
    onChange(digitsOnly);
  };

  const helperId = helperText ? `${id}-helper` : undefined;
  const describedBy = [helperId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-[var(--text-primary)]">
        {label}
      </label>
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          id={id}
          name={name}
          type={visible ? 'text' : 'password'}
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={4}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          required={required}
          disabled={disabled}
          aria-invalid={ariaInvalid || undefined}
          value={value}
          onChange={handleChange}
          placeholder={placeholder}
          aria-describedby={describedBy}
          data-testid={testId}
          className="font-mono-code w-full min-h-[44px] rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2.5 pr-12 text-base tracking-[0.25em] text-[var(--text-primary)] placeholder:tracking-normal placeholder:font-sans placeholder:text-[var(--text-muted)] disabled:bg-[var(--bg-surface-muted)] disabled:text-[var(--text-secondary)]"
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? 'Ocultar PIN' : 'Mostrar PIN'}
          aria-pressed={visible}
          disabled={disabled}
          className="btn-press hover-surface absolute right-0.5 flex h-11 w-11 items-center justify-center rounded-md text-[var(--text-secondary)] disabled:opacity-50"
        >
          {visible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
        </button>
      </div>
      {helperText ? (
        <p id={helperId} className="text-xs text-[var(--text-secondary)]">
          {helperText}
        </p>
      ) : null}
    </div>
  );
}
