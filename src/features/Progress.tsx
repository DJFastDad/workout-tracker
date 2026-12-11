import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../data/db';

export function Progress() {
  const sets = useLiveQuery(() => db.loggedSets.count(), []);
  return (
    <section className="screen">
      <h1>Progress</h1>
      {sets === 0 && (
        <div className="card">
          <p>No workouts logged yet.</p>
          <p className="muted">Records, scores and charts appear after your first logged set.</p>
        </div>
      )}
    </section>
  );
}
