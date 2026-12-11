import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../data/db';

export function Train() {
  const active = useLiveQuery(() => db.userPrograms.where('status').equals('active').count(), []);
  return (
    <section className="screen">
      <h1>Train</h1>
      {active === 0 && (
        <div className="card" data-testid="train-empty">
          <p>No active program yet.</p>
          <p className="muted">
            Pick or generate a program, then start it to see today's workout here.
          </p>
          <Link to="/programs">Go to Programs</Link>
        </div>
      )}
    </section>
  );
}
