import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { listProgramItems, setFavorite } from '../data/programs';
import {
  emptyCriteria,
  filterPrograms,
  toggle,
  type Criteria,
  type Segment,
} from '../domain/programFilter';
import { Chip } from '../components/Chip';
import { FiltersSheet } from './FiltersSheet';
import { ImportSheet } from './ImportSheet';

const SEGMENTS: { id: Segment; label: string }[] = [
  { id: 'library', label: 'Library' },
  { id: 'mine', label: 'Mine' },
  { id: 'saved', label: 'Saved' },
];

export function Programs() {
  const items = useLiveQuery(listProgramItems, []);
  const [criteria, setCriteria] = useState<Criteria>(emptyCriteria());
  const [searchText, setSearchText] = useState('');
  const [filters, setFilters] = useState(false);
  const [importing, setImporting] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCriteria((c) => ({ ...c, search: searchText })), 250);
    return () => clearTimeout(timer.current);
  }, [searchText]);

  const shown = items ? filterPrograms(items, criteria) : [];
  const filtered =
    criteria.goals.length +
      criteria.equipment.length +
      criteria.levels.length +
      criteria.days.length >
      0 || criteria.search !== '';

  return (
    <section className="screen">
      <div className="row">
        <h1>Programs</h1>
        <button onClick={() => setImporting(true)}>Import</button>
      </div>
      <div className="actions" style={{ marginTop: 0 }}>
        <Link className="btn primary" to="/generate">
          Generate program
        </Link>
        <Link className="btn" to="/builder/new">
          New program
        </Link>
      </div>
      <div className="seg" role="group" aria-label="Segment" style={{ marginBottom: 8 }}>
        {SEGMENTS.map((s) => (
          <button
            key={s.id}
            aria-pressed={criteria.segment === s.id}
            onClick={() => setCriteria({ ...criteria, segment: s.id })}
          >
            {s.label}
          </button>
        ))}
      </div>
      <input
        className="text"
        type="search"
        aria-label="Search programs by title"
        placeholder="Search title"
        value={searchText}
        onChange={(e) => setSearchText(e.target.value)}
      />
      <div className="chips scroll" role="group" aria-label="Quick filters">
        <button className="chip" onClick={() => setFilters(true)}>
          Filters
        </button>
        <Chip
          on={criteria.goals.includes('muscle')}
          onClick={() => setCriteria({ ...criteria, goals: toggle(criteria.goals, 'muscle') })}
        >
          Muscle
        </Chip>
        <Chip
          on={criteria.goals.includes('strength')}
          onClick={() => setCriteria({ ...criteria, goals: toggle(criteria.goals, 'strength') })}
        >
          Strength
        </Chip>
        <Chip
          on={criteria.equipment.includes('at_home')}
          onClick={() =>
            setCriteria({ ...criteria, equipment: toggle(criteria.equipment, 'at_home') })
          }
        >
          At Home
        </Chip>
        {(['beginner', 'intermediate', 'advanced'] as const).map((l) => (
          <Chip
            key={l}
            on={criteria.levels.includes(l)}
            onClick={() => setCriteria({ ...criteria, levels: toggle(criteria.levels, l) })}
          >
            {l[0].toUpperCase() + l.slice(1)}
          </Chip>
        ))}
        {[2, 3, 4, 5, 6].map((d) => (
          <Chip
            key={d}
            on={criteria.days.includes(d)}
            onClick={() => setCriteria({ ...criteria, days: toggle(criteria.days, d) })}
          >
            {d} days
          </Chip>
        ))}
      </div>

      {items === undefined && <p className="muted">Loading…</p>}
      {items && shown.length === 0 && (
        <div className="card" data-testid="programs-empty">
          {filtered ? (
            <>
              <p>No programs match these filters.</p>
              <button
                className="link"
                onClick={() => {
                  setSearchText('');
                  setCriteria({ ...emptyCriteria(), segment: criteria.segment });
                }}
              >
                Reset filters
              </button>
            </>
          ) : criteria.segment === 'mine' ? (
            <p>You have not created or generated a program yet.</p>
          ) : criteria.segment === 'saved' ? (
            <p>No saved programs. Tap the star on a program to save it here.</p>
          ) : (
            <p>The library is empty. Import a program file to add one.</p>
          )}
        </div>
      )}
      {shown.map((p) => (
        <div className="card pcard" key={p.id} data-testid="program-card">
          <Link className="main" to={`/programs/${p.id}`}>
            <div className="title">{p.title}</div>
            <div className="muted">
              {p.userRating ? `★ ${p.userRating} your rating · ` : ''}
              {p.level[0].toUpperCase() + p.level.slice(1)} · {p.daysPerWeek} days · {p.weeks} weeks
              · run {p.timesRun} {p.timesRun === 1 ? 'time' : 'times'}
            </div>
          </Link>
          <button
            className="star"
            aria-pressed={p.favorite}
            aria-label={p.favorite ? `Remove ${p.title} from saved` : `Save ${p.title}`}
            onClick={() => setFavorite(p.id, !p.favorite)}
          >
            {p.favorite ? '★' : '☆'}
          </button>
        </div>
      ))}
      {filters && items && (
        <FiltersSheet
          criteria={criteria}
          items={items}
          onApply={(c) => {
            setCriteria(c);
            setFilters(false);
          }}
          onClose={() => setFilters(false)}
        />
      )}
      {importing && <ImportSheet onClose={() => setImporting(false)} />}
    </section>
  );
}
