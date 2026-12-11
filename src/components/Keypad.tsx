export type KpField = 'weight' | 'reps' | 'rpe';

/** Props that make a set-row input use the on-screen keypad instead of the phone keyboard. */
export const kpInput = (field: KpField, setId: string) => ({
  'data-kp': field,
  'data-set': setId,
  inputMode: 'none' as const,
  onFocus: (e: React.FocusEvent<HTMLInputElement>) => e.currentTarget.select(),
});

const setNativeValue = (el: HTMLInputElement, value: string) => {
  // React tracks the value itself, so write through the native setter and fire a real input event.
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
};

function edit(fn: (value: string, start: number, end: number) => [string, number]) {
  const el = document.activeElement;
  if (!(el instanceof HTMLInputElement) || !el.dataset.kp) return;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? start;
  const [value, caret] = fn(el.value, start, end);
  setNativeValue(el, value);
  el.setSelectionRange(caret, caret);
}

const press = (key: string) =>
  edit((v, s, e) => {
    if (key === '.' && (v.slice(0, s) + v.slice(e)).includes('.')) return [v, s];
    return [v.slice(0, s) + key + v.slice(e), s + 1];
  });

const backspace = () =>
  edit((v, s, e) =>
    s !== e
      ? [v.slice(0, s) + v.slice(e), s]
      : s === 0
        ? [v, 0]
        : [v.slice(0, s - 1) + v.slice(s), s - 1],
  );

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'];
const TABS: { id: KpField; label: string }[] = [
  { id: 'weight', label: 'Weight' },
  { id: 'reps', label: 'Reps' },
  { id: 'rpe', label: 'RPE' },
];

/** Number pad pinned to the bottom of the workout screen, like Boostcamp's. Keys never steal focus from the field. */
export function Keypad({
  field,
  unit,
  nextLabel,
  onField,
  onNext,
}: {
  field: KpField;
  unit: string;
  nextLabel: string;
  onField: (f: KpField) => void;
  onNext: () => void;
}) {
  const keep = (e: React.SyntheticEvent) => e.preventDefault();
  return (
    <div
      className="keypad"
      role="group"
      aria-label="Number pad"
      onPointerDown={keep}
      onMouseDown={keep}
    >
      <div className="kp-bar">
        <div className="kp-tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={field === t.id}
              className={field === t.id ? 'on' : ''}
              onClick={() => onField(t.id)}
            >
              {t.label}
              {t.id === 'weight' ? <span className="kp-unit"> {unit}</span> : null}
            </button>
          ))}
        </div>
        <button className="kp-next" onClick={onNext}>
          {nextLabel}
        </button>
      </div>
      <div className="kp-keys">
        {KEYS.map((k) => (
          <button
            key={k}
            className="kp-key"
            aria-label={k === '⌫' ? 'Backspace' : k === '.' ? 'Decimal point' : k}
            onClick={() => (k === '⌫' ? backspace() : press(k))}
          >
            {k}
          </button>
        ))}
      </div>
    </div>
  );
}
