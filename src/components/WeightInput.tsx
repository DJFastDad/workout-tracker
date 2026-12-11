import { useState } from 'react';
import { displayWeight, toKg, type Unit } from '../domain/units';

interface Props {
  valueKg: number | null;
  unit: Unit;
  onChangeKg: (kg: number | null) => void;
  label: string;
  id?: string;
  extra?: React.InputHTMLAttributes<HTMLInputElement>;
}

/** Number field in the user's unit that stores kilograms. */
export function WeightInput({ valueKg, unit, onChangeKg, label, id, extra }: Props) {
  const shown = valueKg === null ? '' : String(displayWeight(valueKg, unit));
  const [text, setText] = useState(shown);
  // Re-sync when the stored value changes from outside (for example a unit switch), but not while typing.
  const [synced, setSynced] = useState(shown);
  if (synced !== shown) {
    setSynced(shown);
    setText(shown);
  }
  return (
    <input
      id={id}
      className="num"
      aria-label={`${label} (${unit})`}
      inputMode="decimal"
      {...extra}
      value={text}
      onChange={(e) => {
        const raw = e.target.value.replace(',', '.');
        setText(e.target.value);
        const n = parseFloat(raw);
        onChangeKg(raw.trim() === '' || Number.isNaN(n) || n < 0 ? null : toKg(n, unit));
      }}
    />
  );
}
