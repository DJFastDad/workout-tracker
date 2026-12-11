import { useState } from 'react';
import { format } from 'date-fns';
import { useLiveQuery } from 'dexie-react-hooks';
import { deleteBodyweight, listBodyMetrics, saveBodyweight } from '../../data/progress';
import { LineChart } from '../../components/LineChart';
import { WeightInput } from '../../components/WeightInput';
import { BackHeader } from './BackHeader';
import { useApp, useUnit } from '../store';
import { movingAverage } from '../../domain/trends';
import { displayWeight, formatWeight } from '../../domain/units';

export function Bodyweight() {
  const unit = useUnit();
  const toast = useApp((s) => s.showToast);
  const rows = useLiveQuery(listBodyMetrics, []);
  const [date, setDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [kg, setKg] = useState<number | null>(null);
  if (rows === undefined) return null;
  const at = (d: string) => new Date(`${d}T12:00:00`).getTime();
  const avg = movingAverage(rows.map((r) => ({ date: r.date, value: r.bodyweightKg })));
  const toY = (v: number) => Math.round(displayWeight(v, unit) * 10) / 10;

  const save = async () => {
    try {
      if (kg === null) throw new Error('Enter your bodyweight');
      await saveBodyweight(date, kg);
      setKg(null);
      await useApp.getState().patchSettings({});
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save');
    }
  };

  return (
    <section className="screen">
      <BackHeader title="Bodyweight" />
      <div className="card">
        <div className="stack">
          <label>
            Date
            <input
              className="text"
              type="date"
              value={date}
              max={format(new Date(), 'yyyy-MM-dd')}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label>
            Bodyweight
            <WeightInput valueKg={kg} unit={unit} label="Bodyweight" onChangeKg={setKg} />
          </label>
          <button className="primary" onClick={save}>
            Save
          </button>
        </div>
      </div>
      {rows.length > 0 && (
        <div className="card">
          <h2>Trend</h2>
          <p className="muted">Dots are entries; the thick line is the 7-day average.</p>
          <LineChart
            points={rows.map((r) => ({ x: at(r.date), y: toY(r.bodyweightKg) }))}
            overlay={avg.map((a) => ({ x: at(a.date), y: toY(a.value) }))}
            format={(y) => `${y} ${unit}`}
            label="Bodyweight"
          />
        </div>
      )}
      <div className="card">
        <h2>Entries</h2>
        {rows.length === 0 && <p className="muted">No entries yet.</p>}
        {[...rows].reverse().map((r) => (
          <div className="row" key={r.id}>
            <span>
              {new Date(`${r.date}T12:00:00`).toLocaleDateString([], {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })}
            </span>
            <span>{formatWeight(r.bodyweightKg, unit)}</span>
            <button
              className="danger"
              aria-label={`Delete entry for ${r.date}`}
              onClick={() => deleteBodyweight(r.id)}
            >
              Delete
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
