import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getTrends } from '../../data/scores';
import { BackHeader } from './BackHeader';
import { LineChart } from '../../components/LineChart';
import { useUnit } from '../store';
import { displayWeight } from '../../domain/units';
import { MUSCLES, MUSCLE_LABELS } from '../../config/vocab';
import { progressView } from '../../config';

export function Trends() {
  const unit = useUnit();
  const weeks = useLiveQuery(() => getTrends(), []);
  const [muscle, setMuscle] = useState<string>('chest');
  if (weeks === undefined) return null;
  const at = (w: { weekStart: string }) => new Date(`${w.weekStart}T12:00:00`).getTime();
  const any = weeks.some((w) => w.sessions > 0);
  return (
    <section className="screen">
      <BackHeader title="Training trends" />
      <p className="muted">The last {progressView.trendWeeks} weeks. Warm-ups are not counted.</p>
      {!any ? (
        <div className="card">
          <p>Trends appear after your first finished workout.</p>
        </div>
      ) : (
        <>
          <div className="card">
            <h2>Weekly volume</h2>
            <LineChart
              points={weeks.map((w) => ({
                x: at(w),
                y: Math.round(displayWeight(w.volumeKg, unit)),
              }))}
              format={(y) => `${y} ${unit}`}
              label="Weekly volume"
            />
          </div>
          <div className="card">
            <h2>Sessions per week</h2>
            <LineChart
              points={weeks.map((w) => ({ x: at(w), y: w.sessions }))}
              format={(y) => String(y)}
              label="Sessions per week"
            />
          </div>
          <div className="card">
            <h2>Average RPE</h2>
            {weeks.some((w) => w.avgRpe !== null) ? (
              <LineChart
                points={weeks
                  .filter((w) => w.avgRpe !== null)
                  .map((w) => ({ x: at(w), y: w.avgRpe as number }))}
                format={(y) => String(y)}
                label="Average RPE"
              />
            ) : (
              <p className="muted">Log an RPE on your sets to see this.</p>
            )}
          </div>
          <div className="card">
            <h2>Sets per muscle</h2>
            <select aria-label="Muscle" value={muscle} onChange={(e) => setMuscle(e.target.value)}>
              {MUSCLES.map((m) => (
                <option key={m} value={m}>
                  {MUSCLE_LABELS[m]}
                </option>
              ))}
            </select>
            <LineChart
              points={weeks.map((w) => ({ x: at(w), y: w.muscles[muscle] ?? 0 }))}
              format={(y) => String(y)}
              label={`Weekly sets for ${MUSCLE_LABELS[muscle]}`}
            />
          </div>
        </>
      )}
    </section>
  );
}
