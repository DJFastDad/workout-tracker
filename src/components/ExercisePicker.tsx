import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../data/db';
import { exerciseRepo } from '../data/repo';
import { Sheet } from './Sheet';
import { Chip } from './Chip';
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
}

/** Searchable exercise list with a muscle filter and an inline way to add a custom exercise. */
export function ExercisePicker({ heading, onPick, onClose, suggested, prescribed }: Props) {
  const all = useLiveQuery(
    () => db.exercises.filter((e) => !e.archived && !e.deletedAt).toArray(),
    [],
  );
  const [q, setQ] = useState('');
  const prescribedIds = new Set((prescribed ?? []).map((e) => e.id));
  const similar = (suggested ?? []).filter((e) => !prescribedIds.has(e.id));
  const [muscle, setMuscle] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [newMuscle, setNewMuscle] = useState<string>(MUSCLES[0]);
  const [equipment, setEquipment] = useState<string>('dumbbell');
  const [error, setError] = useState('');

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (all ?? [])
      .filter((e) => !muscle || e.primaryMuscles.includes(muscle))
      .filter((e) => !needle || e.name.toLowerCase().includes(needle))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [all, q, muscle]);

  const create = async () => {
    try {
      const ex = await exerciseRepo.createCustom({ name, primaryMuscle: newMuscle, equipment });
      onPick(ex);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    }
  };

  return (
    <Sheet title={heading} onClose={onClose}>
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
          <div className="chips scroll" role="group" aria-label="Muscle filter">
            {MUSCLES.map((m) => (
              <Chip key={m} on={muscle === m} onClick={() => setMuscle(muscle === m ? null : m)}>
                {MUSCLE_LABELS[m]}
              </Chip>
            ))}
          </div>
          {prescribed && prescribed.length > 0 && !q && !muscle && (
            <>
              <p className="phase">From your program</p>
              <ul className="picklist" data-testid="picker-prescribed">
                {prescribed.map((e) => (
                  <PickRow key={e.id} e={e} onPick={onPick} />
                ))}
              </ul>
            </>
          )}
          {similar.length > 0 && !q && !muscle && (
            <>
              <p className="phase">Similar exercises</p>
              <ul className="picklist">
                {similar.map((e) => (
                  <PickRow key={e.id} e={e} onPick={onPick} />
                ))}
              </ul>
              <p className="phase">All exercises</p>
            </>
          )}
          <ul className="picklist" data-testid="picker-list">
            {shown.slice(0, 80).map((e) => (
              <PickRow key={e.id} e={e} onPick={onPick} />
            ))}
          </ul>
          {shown.length === 0 && <p className="muted">No match.</p>}
          <button onClick={() => (setName(q), setAdding(true))}>Add a custom exercise</button>
        </>
      )}
    </Sheet>
  );
}

function PickRow({ e, onPick }: { e: Exercise; onPick: (e: Exercise) => void }) {
  return (
    <li>
      <button className="pick" onClick={() => onPick(e)}>
        <span>{e.name}</span>
        <span className="muted">
          {e.primaryMuscles.map((m) => MUSCLE_LABELS[m] ?? m).join(', ')} · {title(e.equipment)}
        </span>
      </button>
    </li>
  );
}
