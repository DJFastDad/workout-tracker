import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { PlateSheet } from '../components/PlateSheet';
import { backupDue, dailyDue, weeklyDue } from '../domain/reminders';
import { dayKey, weekKey } from '../domain/weekly';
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

const dismissedKey = (k: string) => `lt-dismiss-${k}`;
const readDismissed = (k: string): string | null => {
  try {
    return localStorage.getItem(dismissedKey(k));
  } catch {
    return null;
  }
};
const BACKUP_SNOOZE_DAYS = 3;

export function Train() {
  const nav = useNavigate();
  const [plates, setPlates] = useState(false);
  const [showAll, setShowAll] = useState<Record<string, boolean>>({});
  const settings = useApp((st) => st.settings);
  const [dismissed, setDismissed] = useState<Record<string, string | null>>({});
  const dismiss = (k: string, value: string) => {
    try {
      localStorage.setItem(dismissedKey(k), value);
    } catch {
      /* private mode: the card returns next visit */
    }
    setDismissed((d) => ({ ...d, [k]: value }));
  };
  const seen = (k: string) => (k in dismissed ? dismissed[k] : readDismissed(k));
  const hasData = useLiveQuery(async () => (await db.workouts.count()) > 0, []);
  const trainedToday = useLiveQuery(async () => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return (
      (await db.workouts
        .where('startedAt')
        .aboveOrEqual(start.toISOString())
        .filter((w) => w.endedAt !== null)
        .count()) > 0
    );
  }, []);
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

  if (open === undefined || runs === undefined || !settings) return null;
  const now = new Date();
  const today = dayKey(now);
  const week = weekKey(now, settings.weekStartDay);
  const showBackup =
    backupDue(settings.lastBackupAt, !!hasData, now) &&
    (() => {
      const d = seen('backup');
      return !d || (now.getTime() - new Date(d).getTime()) / 86400000 >= BACKUP_SNOOZE_DAYS;
    })();
  const showDaily =
    dailyDue(
      settings.reminders.dailyTime,
      now,
      !!trainedToday,
      runs.some((r) => r.today),
    ) &&
    seen('daily') !== today &&
    !open;
  const showWeekly =
    weeklyDue(settings.reminders.weeklyPreview, now, settings.weekStartDay) &&
    seen('weekly') !== week &&
    runs.length > 0;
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

      {showDaily && (
        <div className="banner" data-testid="daily-reminder">
          <strong>Workout today</strong>
          <p className="muted">
            {runs
              .filter((r) => r.today)
              .map((r) => `${r.detail.program.title}: ${r.today?.day.name}`)
              .join(', ')}
          </p>
          <button className="link" onClick={() => dismiss('daily', today)}>
            Dismiss
          </button>
        </div>
      )}

      {showWeekly && (
        <div className="banner" data-testid="weekly-preview">
          <strong>This week</strong>
          {runs.map((r) => (
            <p className="muted" key={r.up.id}>
              {r.detail.program.title}: {r.weekDays.map((d) => d.day.name).join(', ')}
            </p>
          ))}
          <button className="link" onClick={() => dismiss('weekly', week)}>
            Dismiss
          </button>
        </div>
      )}

      {showBackup && (
        <div className="banner" data-testid="backup-reminder">
          <strong>Back up your data</strong>
          <p className="muted">
            {settings.lastBackupAt
              ? 'It has been a while since your last backup.'
              : 'You have not made a backup yet.'}{' '}
            Your workouts live only on this device.
          </p>
          <Link className="btn" to="/settings">
            Open backup
          </Link>{' '}
          <button className="link" onClick={() => dismiss('backup', now.toISOString())}>
            Later
          </button>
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
        <div className="card nextup" key={up.id} data-testid="active-program">
          <p className="eyebrow">
            Next up · Week {up.currentWeek + 1} · Day {up.currentDay + 1}
          </p>
          <h2>{today?.day.name ?? detail.program.title}</h2>
          <p className="muted">
            {detail.program.title}: week {up.currentWeek + 1} of {detail.program.weeks}, day{' '}
            {up.currentDay + 1} of {detail.program.daysPerWeek}
          </p>
          <div
            className="progressbar"
            role="progressbar"
            aria-label="Program progress"
            aria-valuenow={Math.round(
              (done.length / Math.max(1, detail.program.weeks * detail.program.daysPerWeek)) * 100,
            )}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              style={{
                width: `${Math.min(100, (done.length / Math.max(1, detail.program.weeks * detail.program.daysPerWeek)) * 100)}%`,
              }}
            />
          </div>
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
              <ul className="exlist">
                {(showAll[up.id] ? today.exercises : today.exercises.slice(0, 3)).map((e) => {
                  const lo = Math.min(...e.sets.map((x) => x.repsMin));
                  const hi = Math.max(...e.sets.map((x) => x.repsMax));
                  return (
                    <li key={e.pe.id}>
                      <span>{e.exercise.name}</span>
                      <span className="muted">
                        {e.sets.length} sets
                        {e.sets.length > 0 && ` · ${lo === hi ? lo : `${lo}-${hi}`} reps`}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {today.exercises.length > 3 && (
                <button
                  className="link"
                  onClick={() => setShowAll((m) => ({ ...m, [up.id]: !m[up.id] }))}
                >
                  {showAll[up.id] ? 'Show less' : `Show ${today.exercises.length - 3} more`}
                </button>
              )}
              <button className="primary start" onClick={() => start(up.id)}>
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
          ▸ Empty workout
        </button>
        <button onClick={() => setPlates(true)}>Plate calculator</button>
      </div>
      <h2 className="eyebrow">Quick actions</h2>
      <div className="tiles">
        <Link className="btn" to="/programs">
          Your library
        </Link>
        <Link className="btn" to="/builder/new">
          Create program
        </Link>
        <Link className="btn" to="/progress/photos">
          Progress pics
        </Link>
        <Link className="btn" to="/progress/muscles">
          Muscle tracker
        </Link>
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
