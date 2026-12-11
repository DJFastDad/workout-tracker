import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../data/db';
import { saveGeneratedProgram } from '../data/programs';
import {
  GeneratorError,
  generateProgram,
  type EquipmentProfile,
  type Experience,
  type Goal,
  type GeneratorResult,
} from '../domain/generator';
import { generator as cfg } from '../config';
import { ExercisePicker } from '../components/ExercisePicker';
import { title as pretty } from '../domain/format';
import { useApp } from './store';
import type { Exercise } from '../data/types';

const GOALS: Goal[] = ['strength', 'muscle', 'general'];
const LEVELS: Experience[] = ['beginner', 'intermediate', 'advanced'];
const EQUIP: { id: EquipmentProfile; label: string }[] = [
  { id: 'full_gym', label: 'Full gym' },
  { id: 'garage_gym', label: 'Garage gym' },
  { id: 'dumbbell_only', label: 'Dumbbells only' },
  { id: 'home', label: 'At home' },
];

export function Generate() {
  const nav = useNavigate();
  const toast = useApp((s) => s.showToast);
  const exercises = useLiveQuery(
    () => db.exercises.filter((e) => !e.archived && !e.deletedAt).toArray(),
    [],
  );
  const [goal, setGoal] = useState<Goal>('muscle');
  const [experience, setExperience] = useState<Experience>('beginner');
  const [days, setDays] = useState(3);
  const [minutes, setMinutes] = useState(60);
  const [equipment, setEquipment] = useState<EquipmentProfile>('full_gym');
  const [weeks, setWeeks] = useState<number>(cfg.defaultWeeks);
  const [excluded, setExcluded] = useState<Exercise[]>([]);
  const [picking, setPicking] = useState(false);
  const [result, setResult] = useState<GeneratorResult | null>(null);
  const [error, setError] = useState('');

  if (!exercises) return null;

  const run = () => {
    try {
      const r = generateProgram(
        {
          goal,
          experience,
          daysPerWeek: days,
          sessionMinutes: minutes,
          equipment,
          weeks,
          excludedIds: excluded.map((e) => e.id),
        },
        exercises.map((e) => ({
          id: e.id,
          name: e.name,
          primary: e.primaryMuscles,
          secondary: e.secondaryMuscles,
          equipment: e.equipment,
          pattern: e.movementPattern,
          strengthLift: e.strengthLift,
        })),
      );
      setResult(r);
      setError('');
    } catch (e) {
      setResult(null);
      setError(e instanceof GeneratorError ? e.message : 'Could not generate a program');
    }
  };

  const save = async () => {
    if (!result) return;
    try {
      const id = await saveGeneratedProgram(result.tree);
      toast('Saved to Mine');
      nav(`/programs/${id}`, { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    }
  };

  const nameOf = (key: string) =>
    exercises.find((e) => e.seedKey === key || e.name === key)?.name ?? key;
  const firstWeek = result?.tree.days.filter((d) => d.weekIndex === 0) ?? [];

  return (
    <section className="screen">
      <Link to="/programs" className="back">
        ‹ Programs
      </Link>
      <h1>Generate a program</h1>
      <p className="muted">
        Built on your device from the exercise library. Nothing is sent anywhere.
      </p>

      <div className="card stack">
        <div>
          <span className="muted">Goal</span>
          <div className="seg" role="group" aria-label="Goal">
            {GOALS.map((g) => (
              <button key={g} aria-pressed={goal === g} onClick={() => setGoal(g)}>
                {pretty(g)}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className="muted">Experience</span>
          <div className="seg" role="group" aria-label="Experience">
            {LEVELS.map((g) => (
              <button key={g} aria-pressed={experience === g} onClick={() => setExperience(g)}>
                {pretty(g)}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className="muted">Days per week</span>
          <div className="seg" role="group" aria-label="Days per week">
            {[2, 3, 4, 5, 6].map((n) => (
              <button key={n} aria-pressed={days === n} onClick={() => setDays(n)}>
                {n}
              </button>
            ))}
          </div>
        </div>
        <label>
          Minutes per session
          <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
            {cfg.ui.sessionMinutes.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <label>
          Equipment
          <select
            value={equipment}
            onChange={(e) => setEquipment(e.target.value as EquipmentProfile)}
          >
            {EQUIP.map((e) => (
              <option key={e.id} value={e.id}>
                {e.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Length in weeks
          <select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
            {cfg.ui.weeks.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <div>
          <span className="muted">Exercises to avoid (for example because of an injury)</span>
          {excluded.map((e) => (
            <div className="row" key={e.id}>
              <span>{e.name}</span>
              <button
                aria-label={`Allow ${e.name} again`}
                onClick={() => setExcluded(excluded.filter((x) => x.id !== e.id))}
              >
                ✕
              </button>
            </div>
          ))}
          <button onClick={() => setPicking(true)}>Avoid an exercise</button>
        </div>
        <button className="primary" onClick={run}>
          Generate
        </button>
      </div>

      {error && (
        <div className="banner" role="alert">
          {error}
        </div>
      )}

      {result && (
        <div className="card" data-testid="generated">
          <h2>{result.tree.title}</h2>
          <p>{result.tree.description}</p>
          <p className="muted">
            {weeks} weeks, about {result.tree.minutesPerWorkout} min per session
          </p>
          {firstWeek.map((d) => (
            <div key={d.dayIndex}>
              <strong>{d.name}</strong>
              <ul className="exlist">
                {d.exercises.map((e, i) => (
                  <li key={i}>
                    {nameOf(e.exercise)} <span className="muted">{e.sets.length} sets</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {result.notes.length > 0 && (
            <div className="banner">
              <strong>Notes</strong>
              <ul>
                {result.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="actions">
            <button className="primary" onClick={save}>
              Save to Mine
            </button>
          </div>
        </div>
      )}

      {picking && (
        <ExercisePicker
          heading="Avoid an exercise"
          onClose={() => setPicking(false)}
          onPick={(e) => {
            setExcluded(excluded.some((x) => x.id === e.id) ? excluded : [...excluded, e]);
            setPicking(false);
          }}
        />
      )}
    </section>
  );
}
