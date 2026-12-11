import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { listPerformedExercises } from '../../data/progress';
import { BackHeader } from './BackHeader';

export function ExerciseList() {
  const list = useLiveQuery(listPerformedExercises, []);
  const [q, setQ] = useState('');
  if (list === undefined) return null;
  const shown = list.filter((x) => x.exercise.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <section className="screen">
      <BackHeader title="Exercises" />
      {list.length === 0 ? (
        <div className="card">
          <p>Exercises you log will be listed here with their records and charts.</p>
        </div>
      ) : (
        <>
          <input
            className="text"
            type="search"
            aria-label="Search your exercises"
            placeholder="Search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <div className="card" data-testid="exercise-list">
            {shown.map((x) => (
              <Link
                className="navrow"
                key={x.exercise.id}
                to={`/progress/exercise/${x.exercise.id}`}
              >
                <span>{x.exercise.name}</span>
                <span className="muted">{x.sets} sets ›</span>
              </Link>
            ))}
            {shown.length === 0 && <p className="muted">No match.</p>}
          </div>
        </>
      )}
    </section>
  );
}
