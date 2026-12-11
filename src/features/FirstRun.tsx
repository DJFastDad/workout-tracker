import { useState } from 'react';
import { format } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import { useApp } from './store';
import { NumField } from '../components/NumField';
import { WeightInput } from '../components/WeightInput';
import { saveBodyweight } from '../data/progress';
import { lbToKg } from '../domain/units';
import { defaults } from '../config';
import { title } from '../domain/format';
import type { Sex, Unit } from '../data/types';

/** One screen, shown once. Everything on it is optional and only feeds the Strength Score. */
export function FirstRun() {
  const nav = useNavigate();
  const { settings, patchSettings } = useApp();
  const [unit, setUnit] = useState<Unit>(settings?.unit ?? 'kg');
  const [sex, setSex] = useState<Sex>('unspecified');
  const [birth, setBirth] = useState<number | null>(null);
  const [bw, setBw] = useState<number | null>(null);
  if (!settings) return null;

  const finish = async (useAnswers: boolean) => {
    const patch: Parameters<typeof patchSettings>[0] = { firstRunDone: true };
    if (useAnswers) {
      patch.unit = unit;
      patch.sex = sex;
      patch.birthYear = birth && birth > 1900 ? birth : null;
      // Standard bar and plates for the chosen unit.
      if (unit !== settings.unit) {
        patch.defaultBarKg = unit === 'lb' ? defaults.defaultBarKg.lb : defaults.defaultBarKg.kg;
        patch.plateInventory = (
          unit === 'lb' ? defaults.plateInventoryLb.map(lbToKg) : defaults.plateInventoryKg
        ).map((kg) => ({ kg, count: null }));
      }
    }
    await patchSettings(patch);
    if (useAnswers && bw && bw > 0) {
      await saveBodyweight(format(new Date(), 'yyyy-MM-dd'), bw);
      await patchSettings({});
    }
    nav('/programs', { replace: true });
  };

  return (
    <section className="screen first-run" data-testid="first-run">
      <h1>Welcome</h1>
      <p>
        Everything stays on this device: no account, no server. Answer what you like. These answers
        only feed your Strength Score and can be changed later in Settings.
      </p>
      <div className="card stack">
        <div className="row">
          <span id="fr-unit">Units</span>
          <div className="seg" role="group" aria-labelledby="fr-unit">
            {(['kg', 'lb'] as Unit[]).map((u) => (
              <button key={u} aria-pressed={unit === u} onClick={() => setUnit(u)}>
                {u}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span id="fr-sex" className="muted">
            Sex (optional)
          </span>
          <div className="seg" role="group" aria-labelledby="fr-sex">
            {(['male', 'female', 'unspecified'] as Sex[]).map((s) => (
              <button key={s} aria-pressed={sex === s} onClick={() => setSex(s)}>
                {s === 'unspecified' ? 'Skip' : title(s)}
              </button>
            ))}
          </div>
        </div>
        <label>
          Birth year (optional)
          <NumField
            label="Birth year"
            min={1900}
            max={new Date().getFullYear()}
            value={birth}
            onChange={setBirth}
          />
        </label>
        <label>
          Bodyweight (optional)
          <WeightInput valueKg={bw} unit={unit} label="Bodyweight" onChangeKg={setBw} />
        </label>
        <button className="primary" onClick={() => finish(true)}>
          Continue
        </button>
        <button className="link" onClick={() => finish(false)}>
          Skip
        </button>
      </div>
    </section>
  );
}
