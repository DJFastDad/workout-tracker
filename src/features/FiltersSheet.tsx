import { useState } from 'react';
import { Sheet } from '../components/Sheet';
import { Chip } from '../components/Chip';
import {
  countMatches,
  emptyCriteria,
  toggle,
  type Criteria,
  type ProgramListItem,
  type SortMode,
} from '../domain/programFilter';

const SORTS: { id: SortMode; label: string }[] = [
  { id: 'recommended', label: 'Recommended' },
  { id: 'popular', label: 'Popular' },
  { id: 'new', label: 'New' },
];

interface Props {
  criteria: Criteria;
  items: ProgramListItem[];
  onApply: (c: Criteria) => void;
  onClose: () => void;
}

export function FiltersSheet({ criteria, items, onApply, onClose }: Props) {
  const [draft, setDraft] = useState(criteria);
  const count = countMatches(items, draft);
  return (
    <Sheet
      title="All filters"
      onClose={onClose}
      footer={
        <>
          <button
            className="link"
            onClick={() =>
              setDraft({ ...emptyCriteria(), segment: draft.segment, search: draft.search })
            }
          >
            Reset
          </button>
          <button className="primary" onClick={() => onApply(draft)}>
            Show {count} {count === 1 ? 'program' : 'programs'}
          </button>
        </>
      }
    >
      <h3>Sort</h3>
      <div className="chips" role="group" aria-label="Sort">
        {SORTS.map((s) => (
          <Chip
            key={s.id}
            on={draft.sort === s.id}
            onClick={() => setDraft({ ...draft, sort: s.id })}
          >
            {s.label}
          </Chip>
        ))}
      </div>
      <h3>Goal</h3>
      <div className="chips" role="group" aria-label="Goal">
        {(['strength', 'muscle', 'general'] as const).map((g) => (
          <Chip
            key={g}
            on={draft.goals.includes(g)}
            onClick={() => setDraft({ ...draft, goals: toggle(draft.goals, g) })}
          >
            {g === 'muscle' ? 'Muscle' : g === 'strength' ? 'Strength' : 'General'}
          </Chip>
        ))}
      </div>
      <h3>Equipment</h3>
      <div className="chips" role="group" aria-label="Equipment">
        {(
          [
            ['full_gym', 'Full Gym'],
            ['garage_gym', 'Garage Gym'],
            ['dumbbell_only', 'Dumbbell Only'],
            ['at_home', 'At Home'],
          ] as const
        ).map(([id, label]) => (
          <Chip
            key={id}
            on={draft.equipment.includes(id)}
            onClick={() => setDraft({ ...draft, equipment: toggle(draft.equipment, id) })}
          >
            {label}
          </Chip>
        ))}
      </div>
      <h3>Level</h3>
      <div className="chips" role="group" aria-label="Level">
        {(['beginner', 'intermediate', 'advanced'] as const).map((l) => (
          <Chip
            key={l}
            on={draft.levels.includes(l)}
            onClick={() => setDraft({ ...draft, levels: toggle(draft.levels, l) })}
          >
            {l[0].toUpperCase() + l.slice(1)}
          </Chip>
        ))}
      </div>
      <h3>Days per week</h3>
      <div className="chips" role="group" aria-label="Days per week">
        {[2, 3, 4, 5, 6].map((d) => (
          <Chip
            key={d}
            on={draft.days.includes(d)}
            onClick={() => setDraft({ ...draft, days: toggle(draft.days, d) })}
          >
            {d}
          </Chip>
        ))}
      </div>
    </Sheet>
  );
}
