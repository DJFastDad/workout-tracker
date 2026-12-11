import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../data/db';
import { exerciseRepo } from '../data/repo';
import { Sheet } from './Sheet';
import { EQUIPMENT, MUSCLES, MUSCLE_LABELS } from '../config/vocab';
import { title } from '../domain/format';
import type { Exercise } from '../data/types';

interface Props {
  heading: string;
  onPick: (exercise: Exercise) => void;
  onClose: () => void;
  /** Exercises shown first and labelled, for example swap alternatives. */
  suggested?: Exercise[];
  /** The program's own alternatives for this exercise, shown above everything else. */
  prescribed?: Exercise[];
  /** When set, a tap selects a row and this button confirms it, as in Boostcamp's swap screen. */
  confirmLabel?: string;
}

/** Searchable exercise list with a muscle filter and an inline way to add a custom exercise. */
export function ExercisePicker({
  heading,
  onPick,
  onClose,
  suggested,
  prescribed,
  confirmLabel,
}: Props) {
  const all = useLiveQuery(
    () => db.exercises.filter((e) => !e.archived && !e.deletedAt).toArray(),
    [],
  );
  const [q, setQ] = useState('');
  const prescribedIds = new Set((prescribed ?? []).map((e) => e.id));
  const similar = (suggested ?? []).filter((e) => !prescribedIds.has(e.id));
  const [muscle, setMuscle] = useState<string | null>(null);
  const [gear, setGear] = useState<string | null>(null);
  const [selected, setSelected] = useState<Exercise | null>(null);
  const uses = useLiveQuery(async () => {
    const out: Record<string, number> = {};
    for (const w of await db.workoutExercises.toArray())
      if (!w.deletedAt) out[w.exerciseId] = (out[w.exerciseId] ?? 0) + 1;
    return out;
  }, []);
  const choose = (e: Exercise) => (confirmLabel ? setSelected(e) : onPick(e));
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [newMuscle, setNewMuscle] = useState<string>(MUSCLES[0]);
  const [equipment, setEquipment] = useState<string>('dumbbell');
  const [error, setError] = useState('');

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (all ?? [])
      .filter((e) => !muscle || e.primaryMuscles.includes(muscle))
      .filter((e) => !gear || e.equipment === gear)
      .filter((e) => !needle || e.name.toLowerCase().includes(needle))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [all, q, muscle, gear]);
  const recent = useMemo(
    () =>
      (all ?? [])
        .filter((e) => (uses?.[e.id] ?? 0) > 0)
        .sort((a, b) => (uses?.[b.id] ?? 0) - (uses?.[a.id] ?? 0))
        .slice(0, 8),
    [all, uses],
  );
  const filtering = !!q || !!muscle || !!gear;

  const create = async () => {
    try {
      const ex = await exerciseRepo.createCustom({ name, primaryMuscle: newMuscle, equipment });
      onPick(ex);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    }
  };

  return (
    <Sheet
      title={heading}
      onClose={onClose}
      footer={
        confirmLabel && !adding ? (
          <button
            className="primary"
            disabled={!selected}
            onClick={() => selected && onPick(selected)}
          >
            {confirmLabel}
          </button>
        ) : undefined
      }
    >
      {adding ? (
        <div className="stack">
          <label>
            Name
            <input value={name} onChange={(e) => setName(e.target.value)} className="text" />
          </label>
          <label>
            Main muscle
            <select value={newMuscle} onChange={(e) => setNewMuscle(e.target.value)}>
              {MUSCLES.map((m) => (
                <option key={m} value={m}>
                  {MUSCLE_LABELS[m]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Equipment
            <select value={equipment} onChange={(e) => setEquipment(e.target.value)}>
              {EQUIPMENT.map((m) => (
                <option key={m} value={m}>
                  {title(m)}
                </option>
              ))}
            </select>
          </label>
          {error && (
            <p role="alert" className="danger">
              {error}
            </p>
          )}
          <div className="actions">
            <button className="primary" onClick={create}>
              Save and use
            </button>
            <button onClick={() => setAdding(false)}>Back</button>
          </div>
        </div>
      ) : (
        <>
          <input
            className="text"
            type="search"
            placeholder="Search exercises"
            aria-label="Search exercises"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <div className="filters">
            <select
              aria-label="Muscles"
              value={muscle ?? ''}
              onChange={(e) => setMuscle(e.target.value || null)}
            >
              <option value="">Muscles</option>
              {MUSCLES.map((m) => (
                <option key={m} value={m}>
                  {MUSCLE_LABELS[m]}
                </option>
              ))}
            </select>
            <select
              aria-label="Equipment"
              value={gear ?? ''}
              onChange={(e) => setGear(e.target.value || null)}
            >
              <option value="">Equipment</option>
              {EQUIPMENT.map((m) => (
                <option key={m} value={m}>
                  {title(m)}
                </option>
              ))}
            </select>
          </div>
          {prescribed && prescribed.length > 0 && !filtering && (
            <>
              <p className="phase">From your program</p>
              <ul className="picklist" data-testid="picker-prescribed">
                {prescribed.map((e) => (
                  <PickRow key={e.id} e={e} onPick={choose} selected={selected?.id === e.id} />
                ))}
              </ul>
            </>
          )}
          {similar.length > 0 && !filtering && (
            <>
              <p className="phase">Similar exercises</p>
              <ul className="picklist">
                {similar.map((e) => (
                  <PickRow key={e.id} e={e} onPick={choose} selected={selected?.id === e.id} />
                ))}
              </ul>
            </>
          )}
          {recent.length > 0 && !filtering && (
            <>
              <p className="phase">Recent exercises</p>
              <ul className="picklist" data-testid="picker-recent">
                {recent.map((e) => (
                  <PickRow
                    key={e.id}
                    e={e}
                    onPick={choose}
                    selected={selected?.id === e.id}
                    count={uses?.[e.id]}
                  />
                ))}
              </ul>
            </>
          )}
          {!filtering && <p className="phase">All exercises</p>}
          <ul className="picklist" data-testid="picker-list">
            {shown.slice(0, 80).map((e) => (
              <PickRow key={e.id} e={e} onPick={choose} selected={selected?.id === e.id} />
            ))}
          </ul>
          {shown.length === 0 && <p className="muted">No match.</p>}
          <button onClick={() => (setName(q), setAdding(true))}>Add a custom exercise</button>
        </>
      )}
    </Sheet>
  );
}

function PickRow({
  e,
  onPick,
  selected,
  count,
}: {
  e: Exercise;
  onPick: (e: Exercise) => void;
  selected?: boolean;
  count?: number;
}) {
  return (
    <li>
      <button
        className={`pick${selected ? ' selected' : ''}`}
        aria-pressed={selected}
        onClick={() => onPick(e)}
      >
        <span>{e.name}</span>
        {count ? <span className="count">{count} times</span> : null}
        <span className="muted">
          {e.primaryMuscles.map((m) => MUSCLE_LABELS[m] ?? m).join(', ')} · {title(e.equipment)}
        </span>
      </button>
    </li>
  );
}
