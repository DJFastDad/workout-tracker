import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getMuscleData } from '../../data/scores';
import { BackHeader } from './BackHeader';
import { BodyMap } from '../../components/BodyMap';
import { RadarChart } from '../../components/RadarChart';
import { bandStatus } from '../../domain/muscles';
import { muscleTracker } from '../../config';
import { MUSCLES, MUSCLE_LABELS } from '../../config/vocab';
import type { Period } from '../../domain/tracker';

const PERIODS: { id: Period; label: string }[] = [
  { id: 'this', label: 'This week' },
  { id: 'last', label: 'Last week' },
  { id: 'four', label: '4 weeks' },
];
const VIEWS = ['Heatmap', 'Radar', 'Table'] as const;
type View = (typeof VIEWS)[number];
const STATUS_TEXT = { below: 'Below target', within: 'In target', above: 'Above target' };

export function Muscles() {
  const [period, setPeriod] = useState<Period>('this');
  const [view, setView] = useState<View>('Heatmap');
  const data = useLiveQuery(() => getMuscleData(period), [period]);
  if (data === undefined) return null;
  const { current, change } = data;
  const total = Object.values(current).reduce((a, b) => a + b, 0);

  return (
    <section className="screen">
      <BackHeader title="Muscle Tracker" />
      <p className="muted">
        Hard sets per muscle per week. A working set counts {muscleTracker.primaryWeight} for each
        main muscle and {muscleTracker.secondaryWeight} for each helper. Warm-ups do not count.
        Target: {muscleTracker.bandMin} to {muscleTracker.bandMax} sets. The 4 week view shows the
        weekly average.
      </p>
      <div className="seg" role="group" aria-label="Period">
        {PERIODS.map((p) => (
          <button key={p.id} aria-pressed={period === p.id} onClick={() => setPeriod(p.id)}>
            {p.label}
          </button>
        ))}
      </div>
      <div className="seg" role="group" aria-label="View" style={{ marginTop: 8 }}>
        {VIEWS.map((v) => (
          <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>
            {v}
          </button>
        ))}
      </div>

      {total === 0 && (
        <div className="card" style={{ marginTop: 12 }}>
          <p>No sets in this period.</p>
        </div>
      )}

      {total > 0 && view === 'Heatmap' && (
        <div className="card" style={{ marginTop: 12 }} data-testid="heatmap">
          <BodyMap sets={current} />
          <div className="legend">
            <span>
              <i style={{ background: 'var(--surface-2)' }} />
              None
            </span>
            <span>
              <i
                style={{ background: 'color-mix(in srgb, var(--accent) 30%, var(--surface-2))' }}
              />
              Below {muscleTracker.bandMin}
            </span>
            <span>
              <i style={{ background: 'var(--accent)' }} />
              {muscleTracker.bandMin} to {muscleTracker.bandMax}
            </span>
            <span>
              <i style={{ background: 'var(--warn)' }} />
              Above {muscleTracker.bandMax}
            </span>
          </div>
        </div>
      )}

      {total > 0 && view === 'Radar' && (
        <div className="card" style={{ marginTop: 12 }} data-testid="radar">
          <RadarChart
            max={muscleTracker.bandMax}
            label="Weekly sets per muscle against the top of the target band"
            axes={MUSCLES.map((m) => ({ label: shortLabel(m), value: current[m] ?? 0 }))}
          />
          <p className="muted">The outer ring is {muscleTracker.bandMax} sets.</p>
        </div>
      )}

      {total > 0 && view === 'Table' && (
        <div className="card" style={{ marginTop: 12 }}>
          <table className="data" data-testid="muscle-table">
            <thead>
              <tr>
                <th>Muscle</th>
                <th className="n">Sets</th>
                <th className="n">Change</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {MUSCLES.map((m) => {
                const n = current[m] ?? 0;
                const c = change[m] ?? 0;
                return (
                  <tr key={m}>
                    <td>{MUSCLE_LABELS[m]}</td>
                    <td className="n">{n}</td>
                    <td className="n">{c > 0 ? `+${c}` : c}</td>
                    <td>{STATUS_TEXT[bandStatus(n)]}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="muted">Change is against the period of the same length just before.</p>
        </div>
      )}
    </section>
  );
}

const SHORT: Record<string, string> = {
  front_delts: 'Front delt',
  side_delts: 'Side delt',
  rear_delts: 'Rear delt',
  upper_back: 'Upper back',
  lower_back: 'Low back',
  forearms: 'Forearm',
  hamstrings: 'Hams',
  adductors: 'Adduct.',
  obliques: 'Oblique',
};
const shortLabel = (m: string) => SHORT[m] ?? MUSCLE_LABELS[m] ?? m;
