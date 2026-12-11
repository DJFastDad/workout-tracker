import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../data/db';

export function Programs() {
  const count = useLiveQuery(() => db.programs.filter((p) => !p.deletedAt).count(), []);
  return (
    <section className="screen">
      <h1>Programs</h1>
      <div className="card" data-testid="programs-count">
        {count === undefined ? 'Loading…' : `${count} programs in your library`}
      </div>
    </section>
  );
}
