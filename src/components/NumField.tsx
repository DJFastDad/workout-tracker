import { useState } from 'react';

interface Props {
  value: number | null;
  onChange: (n: number | null) => void;
  label: string;
  decimal?: boolean;
  min?: number;
  max?: number;
  className?: string;
}

/** Number input that lets you clear and retype. Empty means null. Out-of-range values are clamped. */
export function NumField({
  value,
  onChange,
  label,
  decimal = false,
  min = 0,
  max = 9999,
  className = 'num',
}: Props) {
  const shown = value === null ? '' : String(value);
  const [text, setText] = useState(shown);
  const [synced, setSynced] = useState(shown);
  if (synced !== shown) {
    setSynced(shown);
    setText(shown);
  }
  return (
    <input
      className={className}
      aria-label={label}
      inputMode={decimal ? 'decimal' : 'numeric'}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = decimal
          ? parseFloat(e.target.value.replace(',', '.'))
          : parseInt(e.target.value, 10);
        onChange(Number.isNaN(n) ? null : Math.min(max, Math.max(min, n)));
      }}
    />
  );
}
