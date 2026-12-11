import { useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { getExerciseDetail } from '../../data/progress';
import { LineChart } from '../../components/LineChart';
import { BackHeader } from './BackHeader';
import { useUnit } from '../store';
import { displayWeight, formatWeight } from '../../domain/units';
import { title } from '../../domain/format';
import { MUSCLE_LABELS } from '../../config/vocab';

const RECORD_LABEL: Record<string, string> = {
  bestSet: 'Heaviest set',
  e1rm: 'Estimated 1RM',
  maxSetVolume: 'Best set volume',
};

export function ExerciseRecords() {
  const { id = '' } = useParams();
  const unit = useUnit();
  const detail = useLiveQuery(() => getExerciseDetail(id), [id]);
  if (detail === undefined) return null;
  if (detail === null)
    return (
      <section className="screen">
        <BackHeader title="Exercise" />
        <p>Exercise not found.</p>
      </section>
    );
  const { exercise, records, repTable, sessions } = detail;
  const chrono = [...sessions].reverse();
  const at = (s: { date: string }) => new Date(`${s.date}T12:00:00`).getTime();
  const rec = (t: string) => records.find((r) => r.recordType === t && r.repCount === 0);
  const actual1rm = repTable[0].valueKg;
  const fmt = (kg: number) => String(displayWeight(kg, unit));
  const single = (t: string, volume = false) => {
    const r = rec(t);
    if (!r) return '-';
    return volume ? `${displayWeight(r.valueKg, unit)} ${unit}` : formatWeight(r.valueKg, unit);
  };
  const e1rmPoints = chrono
    .filter((s) => s.topE1rmKg !== null)
    .map((s) => ({ x: at(s), y: displayWeight(s.topE1rmKg as number, unit) }));

  return (
    <section className="screen">
      <BackHeader title={exercise.name} />
      <p className="muted">
        {exercise.primaryMuscles.map((m) => MUSCLE_LABELS[m] ?? m).join(', ')} ·{' '}
        {title(exercise.equipment)}
      </p>
      {sessions.length === 0 ? (
        <div className="card">
          <p>No sets logged for this exercise yet.</p>
        </div>
      ) : (
        <>
          <div className="card">
            <h2>Records</h2>
            <table className="data">
              <tbody>
                <tr>
                  <td>{RECORD_LABEL.bestSet}</td>
                  <td className="n">{single('bestSet')}</td>
                </tr>
                <tr>
                  <td>{RECORD_LABEL.e1rm}</td>
                  <td className="n">{single('e1rm')}</td>
                </tr>
                <tr>
                  <td>Actual 1RM</td>
                  <td className="n">{actual1rm === null ? '-' : formatWeight(actual1rm, unit)}</td>
                </tr>
                <tr>
                  <td>{RECORD_LABEL.maxSetVolume}</td>
                  <td className="n">{single('maxSetVolume', true)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="card">
            <h2>Estimated 1RM</h2>
            <LineChart
              points={e1rmPoints}
              format={(y) => `${y} ${unit}`}
              label={`Estimated 1RM for ${exercise.name}`}
            />
          </div>
          <div className="card">
            <h2>Top set weight</h2>
            <LineChart
              points={chrono.map((s) => ({ x: at(s), y: displayWeight(s.topLoadKg, unit) }))}
              format={(y) => `${y} ${unit}`}
              label={`Top set weight for ${exercise.name}`}
            />
          </div>
          <div className="card">
            <h2>Total volume</h2>
            <LineChart
              points={chrono.map((s) => ({
                x: at(s),
                y: Math.round(displayWeight(s.volumeKg, unit)),
              }))}
              format={(y) => `${y} ${unit}`}
              label={`Total volume for ${exercise.name}`}
            />
          </div>

          <div className="card">
            <h2>Best weight at 1 to 12 reps</h2>
            <p className="muted">Counts any set of that many reps or more.</p>
            <table className="data" data-testid="rep-table">
              <tbody>
                {repTable.map((r) => (
                  <tr key={r.reps}>
                    <td>
                      {r.reps} {r.reps === 1 ? 'rep' : 'reps'}
                    </td>
                    <td className="n">{r.valueKg === null ? '-' : `${fmt(r.valueKg)} ${unit}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="card">
            <h2>History</h2>
            {sessions.map((s) => (
              <details key={s.workoutId} className="week">
                <summary>
                  {new Date(`${s.date}T12:00:00`).toLocaleDateString([], {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                  {' · '}
                  {formatWeight(s.topLoadKg, unit)} top
                </summary>
                <ul className="exlist">
                  {s.sets.map((x, i) => (
                    <li key={i}>
                      {x.setType === 'warmup' ? 'Warm-up ' : ''}
                      {fmt(x.addedKg)} {unit} x {x.reps}
                      {x.rpe ? ` @ RPE ${x.rpe}` : ''}
                      {x.isPr ? ' 🏆' : ''}
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
