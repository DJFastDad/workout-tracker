import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { getStrengthData } from '../../data/scores';
import { BackHeader } from './BackHeader';
import { useUnit } from '../store';
import { formatWeight } from '../../domain/units';
import { LIFTS } from '../../domain/scoring';
import type { StrengthLift } from '../../data/types';

const NAMES: Record<StrengthLift, string> = {
  squat: 'Squat',
  deadlift: 'Deadlift',
  bench: 'Bench press',
  ohp: 'Overhead press',
  pull: 'Pull (pull-up or row)',
};
const VIEWS = ['Score', 'Level', 'Max', 'Balance'] as const;
type View = (typeof VIEWS)[number];

export function Strength() {
  const unit = useUnit();
  const data = useLiveQuery(() => getStrengthData(), []);
  const [view, setView] = useState<View>('Score');
  if (data === undefined) return null;
  const { score, bests, bodyweightKg } = data;
  const date = (iso: string) =>
    new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });

  return (
    <section className="screen">
      <BackHeader title="Strength Score" />
      {!bodyweightKg && (
        <div className="banner">
          <p>The score compares your lifts with your bodyweight. Add your bodyweight to see it.</p>
          <Link className="link" to="/progress/bodyweight">
            Add bodyweight
          </Link>
        </div>
      )}
      {bodyweightKg && !score && (
        <div className="card">
          <p>No scored lifts yet.</p>
          <p className="muted">
            Log a squat, deadlift, bench press, overhead press, or a row or pull-up. Each one adds
            to the score.
          </p>
        </div>
      )}
      {score && (
        <>
          <div className="seg" role="group" aria-label="Score view">
            {VIEWS.map((v) => (
              <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>
                {v}
              </button>
            ))}
          </div>

          {view === 'Score' && (
            <div className="card" data-testid="score-card">
              <p className="big">{Math.round(score.overall)}</p>
              <p>
                <strong>{score.level}</strong>
              </p>
              <p className="muted">
                Based on {score.included} of 5 lifts. Out of 100, where 100 is the Super Elite
                standard for every lift.
              </p>
            </div>
          )}

          {view === 'Level' && (
            <div className="card">
              {score.lifts.map((l) => (
                <div key={l.lift} style={{ marginBottom: 14 }}>
                  <div className="row">
                    <span>{NAMES[l.lift]}</span>
                    <strong>{l.level}</strong>
                  </div>
                  {l.next ? (
                    <>
                      <div
                        className="bar"
                        role="progressbar"
                        aria-valuenow={Math.round(l.next.progress * 100)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`Progress to ${l.next.name}`}
                      >
                        <span style={{ width: `${Math.round(l.next.progress * 100)}%` }} />
                      </div>
                      <span className="muted">
                        {Math.round(l.next.progress * 100)}% of the way to {l.next.name}
                      </span>
                    </>
                  ) : (
                    <span className="muted">Top level reached</span>
                  )}
                </div>
              ))}
            </div>
          )}

          {view === 'Max' && (
            <div className="card">
              <table className="data">
                <thead>
                  <tr>
                    <th>Lift</th>
                    <th className="n">Best e1RM</th>
                    <th className="n">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {LIFTS.map((l) => (
                    <tr key={l}>
                      <td>{NAMES[l]}</td>
                      <td className="n">{bests[l] ? formatWeight(bests[l].e1rmKg, unit) : '-'}</td>
                      <td className="n">{bests[l] ? date(bests[l].at) : '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="muted">Estimated one-rep max, not a tested max.</p>
            </div>
          )}

          {view === 'Balance' && (
            <div className="card">
              {score.lifts.map((l) => (
                <div key={l.lift} style={{ marginBottom: 12 }}>
                  <div className="row">
                    <span>
                      {NAMES[l.lift]}
                      {score.weakest === l.lift && <strong> (lowest)</strong>}
                    </span>
                    <strong>{Math.round(l.score)}</strong>
                  </div>
                  <div className="bar" aria-hidden="true">
                    <span style={{ width: `${l.score}%` }} />
                  </div>
                </div>
              ))}
              {score.weakest ? (
                <p>
                  Your lowest scoring lift is <strong>{NAMES[score.weakest]}</strong>.
                </p>
              ) : (
                <p className="muted">Log at least two lifts to compare balance.</p>
              )}
            </div>
          )}
          <p className="muted">
            Thresholds are approximate and adjusted for sex and age from your profile. You can edit
            them in src/seed/standards.json.
          </p>
        </>
      )}
    </section>
  );
}
