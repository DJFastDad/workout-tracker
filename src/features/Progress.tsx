import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { addWeeks } from 'date-fns';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../data/db';
import { cacheWeeklyReport, readWeeklyReport, recentPrs } from '../data/progress';
import { getStrengthData } from '../data/scores';
import { useUnit } from './store';
import { formatWeight } from '../domain/units';
import { MUSCLE_LABELS } from '../config/vocab';

export function Progress() {
  const unit = useUnit();
  const sets = useLiveQuery(() => db.loggedSets.filter((s) => s.completedAt !== null).count(), []);
  const strength = useLiveQuery(() => getStrengthData(), []);
  const prs = useLiveQuery(() => recentPrs(), []);
  const [weekDate, setWeekDate] = useState(() => new Date());
  const result = useLiveQuery(() => readWeeklyReport(weekDate), [weekDate]);
  const report = result?.report;
  useEffect(() => {
    if (result && !result.cached) void cacheWeeklyReport(result.report);
  }, [result]);
  if (sets === undefined) return null;

  const muscles = report
    ? Object.entries(report.muscles)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
    : [];

  return (
    <section className="screen">
      <h1>Progress</h1>
      {sets === 0 && (
        <div className="card">
          <p>No workouts logged yet.</p>
          <p className="muted">Records, scores and charts appear after your first logged set.</p>
        </div>
      )}

      {sets > 0 && (
        <>
          <Link className="card scorecard" to="/progress/strength" data-testid="score-summary">
            <span className="muted">Strength Score</span>
            {strength?.score ? (
              <>
                <span className="big">{Math.round(strength.score.overall)}</span>
                <span>
                  {strength.score.level}, {strength.score.included} of 5 lifts
                </span>
              </>
            ) : (
              <span>
                {strength && !strength.bodyweightKg
                  ? 'Add your bodyweight to see your score'
                  : 'Log a main lift to see your score'}
              </span>
            )}
          </Link>

          <div className="card" data-testid="pr-board">
            <h2>Recent records</h2>
            {prs && prs.length === 0 && (
              <p className="muted">No records yet. Your first set of each lift is the baseline.</p>
            )}
            {prs?.map((p) => (
              <Link className="navrow" key={p.set.id} to={`/progress/exercise/${p.exercise.id}`}>
                <span>
                  🏆 {p.exercise.name}
                  <br />
                  <span className="muted">
                    {formatWeight(p.set.weightKg, unit)} x {p.set.reps}
                    {p.set.e1rmKg ? `, est. 1RM ${formatWeight(p.set.e1rmKg, unit)}` : ''}
                  </span>
                </span>
                <span className="muted">
                  {new Date(p.set.completedAt as string).toLocaleDateString([], {
                    month: 'short',
                    day: 'numeric',
                  })}{' '}
                  ›
                </span>
              </Link>
            ))}
          </div>

          <div className="card" data-testid="weekly-report">
            <div className="row">
              <button
                aria-label="Previous week"
                onClick={() => setWeekDate(addWeeks(weekDate, -1))}
              >
                ‹
              </button>
              <h2 style={{ margin: 0 }}>
                Week of{' '}
                {report
                  ? new Date(`${report.weekStart}T12:00:00`).toLocaleDateString([], {
                      month: 'short',
                      day: 'numeric',
                    })
                  : ''}
              </h2>
              <button aria-label="Next week" onClick={() => setWeekDate(addWeeks(weekDate, 1))}>
                ›
              </button>
            </div>
            {report && (
              <>
                <div className="stat-grid">
                  <div>
                    <span>Workouts</span>
                    <strong>{report.workouts}</strong>
                  </div>
                  <div>
                    <span>Time</span>
                    <strong>{report.minutes} min</strong>
                  </div>
                  <div>
                    <span>Volume</span>
                    <strong>{formatWeight(report.volumeKg, unit)}</strong>
                  </div>
                  <div>
                    <span>New records</span>
                    <strong>{report.prs}</strong>
                  </div>
                  <div>
                    <span>Streak</span>
                    <strong>
                      {report.streakWeeks} wk{report.streakWeeks === 1 ? '' : 's'}
                    </strong>
                  </div>
                </div>
                {muscles.length > 0 && (
                  <p className="muted">
                    Most trained:{' '}
                    {muscles.map(([m, n]) => `${MUSCLE_LABELS[m] ?? m} ${n}`).join(', ')} sets
                  </p>
                )}
              </>
            )}
          </div>
        </>
      )}

      <div className="card">
        <Link className="navrow" to="/progress/strength">
          <span>Strength Score</span>
          <span>›</span>
        </Link>
        <Link className="navrow" to="/progress/muscles">
          <span>Muscle Tracker</span>
          <span>›</span>
        </Link>
        <Link className="navrow" to="/progress/trends">
          <span>Training trends</span>
          <span>›</span>
        </Link>
        <Link className="navrow" to="/progress/review">
          <span>Year in review</span>
          <span>›</span>
        </Link>
        <Link className="navrow" to="/progress/exercises">
          <span>Exercises, records and charts</span>
          <span>›</span>
        </Link>
        <Link className="navrow" to="/progress/history">
          <span>History calendar</span>
          <span>›</span>
        </Link>
        <Link className="navrow" to="/progress/bodyweight">
          <span>Bodyweight</span>
          <span>›</span>
        </Link>
        <Link className="navrow" to="/progress/photos">
          <span>Photos</span>
          <span>›</span>
        </Link>
      </div>
    </section>
  );
}
