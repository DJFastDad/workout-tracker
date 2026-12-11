import { useState } from 'react';

interface Props {
  value: number | null;
  onChange: (n: number | null) => void;
  label: string;
  decimal?: boolean;
  min?: number;
  max?: number;
  className?: string;
  extra?: React.InputHTMLAttributes<HTMLInputElement>;
}

/** Number input that lets you clear and retype. Empty means null. Out-of-range values are clamped when you leave the field. */
export function NumField({
  value,
  onChange,
  label,
  decimal = false,
  min = 0,
  max = 9999,
  className = 'num',
  extra,
}: Props) {
  const parse = (t: string): number | null => {
    const n = decimal ? parseFloat(t.replace(',', '.')) : parseInt(t, 10);
    return Number.isNaN(n) ? null : n;
  };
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
      {...extra}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = parse(e.target.value);
        if (n === null) onChange(null);
        // Half-typed values such as "1" on the way to "1985" are not sent until they are in range.
        else if (n >= min && n <= max) onChange(n);
      }}
      onBlur={() => {
        const n = parse(text);
        if (n === null) return;
        const clamped = Math.min(max, Math.max(min, n));
        setText(String(clamped));
        if (clamped !== n || clamped !== value) onChange(clamped);
      }}
    />
  );
}
