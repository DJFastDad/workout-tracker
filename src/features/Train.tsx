import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { PlateSheet } from '../components/PlateSheet';
import { Link, useNavigate } from 'react-router-dom';
import { db } from '../data/db';
import { getProgramDetail } from '../data/programs';
import {
  getOpenWorkout,
  setAutoProgression,
  startQuickWorkout,
  startWorkoutFromProgram,
} from '../data/workouts';
import { useApp } from './store';

export function Train() {
  const nav = useNavigate();
  const [plates, setPlates] = useState(false);
  const toast = useApp((s) => s.showToast);
  const open = useLiveQuery(async () => (await getOpenWorkout()) ?? null, []);
  const runs = useLiveQuery(async () => {
    const ups = await db.userPrograms.where('status').equals('active').toArray();
    const out = [];
    for (const up of ups) {
      const detail = await getProgramDetail(up.programId);
      if (!detail) continue;
      const today = detail.days.find(
        (d) => d.day.weekIndex === up.currentWeek && d.day.dayIndex === up.currentDay,
      );
      const weekDays = detail.days.filter((d) => d.day.weekIndex === up.currentWeek);
      const done = await db.workouts
        .where('userProgramId')
        .equals(up.id)
        .filter((w) => w.endedAt !== null)
        .toArray();
      out.push({ up, detail, today, weekDays, done });
    }
    return out;
  }, []);
  const recent = useLiveQuery(
    () =>
      db.workouts
        .orderBy('startedAt')
        .reverse()
        .filter((w) => w.endedAt !== null && !w.deletedAt)
        .limit(5)
        .toArray(),
    [],
  );

  const start = async (upId: string) => {
    try {
      nav(`/workout/${await startWorkoutFromProgram(upId)}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not start the workout');
    }
  };

  if (open === undefined || runs === undefined) return null;
  const openStarted = open ? new Date(open.startedAt) : null;

  return (
    <section className="screen">
      <h1>Train</h1>

      {open && (
        <div className="banner" data-testid="resume-banner">
          <strong>Workout in progress</strong>
          <p className="muted">
            {open.name}, started{' '}
            {openStarted!.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
          </p>
          <Link className="btn primary" to={`/workout/${open.id}`}>
            Resume workout
          </Link>
        </div>
      )}

      {runs.length === 0 && (
        <div className="card" data-testid="train-empty">
          <p>No active program yet.</p>
          <p className="muted">
            Pick or generate a program, then start it to see today's workout here.
          </p>
          <Link to="/programs">Go to Programs</Link>
        </div>
      )}

      {runs.map(({ up, detail, today, weekDays, done }) => (
        <div className="card" key={up.id} data-testid="active-program">
          <h2>{detail.program.title}</h2>
          <p className="muted">
            Week {up.currentWeek + 1} of {detail.program.weeks}, day {up.currentDay + 1} of{' '}
            {detail.program.daysPerWeek}
          </p>
          <button
            className="link"
            aria-pressed={up.autoProgression}
            onClick={() => setAutoProgression(up.id, !up.autoProgression)}
          >
            Auto progression: {up.autoProgression ? 'on' : 'off'}
          </button>
          <ol className="weekstrip" aria-label="This week">
            {weekDays.map((d) => {
              const isDone = done.some(
                (w) => w.weekIndex === up.currentWeek && w.dayIndex === d.day.dayIndex,
              );
              const isToday = d.day.dayIndex === up.currentDay;
              return (
                <li
                  key={d.day.id}
                  className={`${isDone ? 'done' : ''}${isToday ? ' today' : ''}`}
                  aria-label={`${d.day.name}${isDone ? ', done' : isToday ? ', next' : ''}`}
                >
                  {isDone ? '✓' : d.day.dayIndex + 1}
                </li>
              );
            })}
          </ol>
          {today ? (
            <>
              <p>
                <strong>{today.day.name}</strong>
              </p>
              <ul className="exlist">
                {today.exercises.slice(0, 6).map((e) => (
                  <li key={e.pe.id}>{e.exercise.name}</li>
                ))}
                {today.exercises.length > 6 && <li>and {today.exercises.length - 6} more</li>}
              </ul>
              <button className="primary" onClick={() => start(up.id)}>
                {open && open.userProgramId === up.id ? 'Resume workout' : 'Start workout'}
              </button>
            </>
          ) : (
            <p className="muted">No workout planned for this day.</p>
          )}
        </div>
      ))}

      <div className="actions">
        <button
          onClick={async () => nav(`/workout/${await startQuickWorkout()}`)}
          data-testid="quick-workout"
        >
          Quick workout
        </button>
        <button onClick={() => setPlates(true)}>Plate calculator</button>
      </div>

      {recent && recent.length > 0 && (
        <>
          <h2>Recent</h2>
          <ul className="recent">
            {recent.map((w) => (
              <li key={w.id}>
                <Link to={`/workout/${w.id}`}>
                  <span>{w.name}</span>
                  <span className="muted">
                    {new Date(w.startedAt).toLocaleDateString([], {
                      month: 'short',
                      day: 'numeric',
                    })}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      {plates && <PlateSheet initialKg={0} onClose={() => setPlates(false)} />}
    </section>
  );
}
