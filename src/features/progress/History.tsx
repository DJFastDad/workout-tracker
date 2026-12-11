import { useState } from 'react';
import { Link } from 'react-router-dom';
import { addMonths } from 'date-fns';
import { useLiveQuery } from 'dexie-react-hooks';
import { workoutsByDay } from '../../data/progress';
import { BackHeader } from './BackHeader';
import { useApp } from '../store';
import { monthGrid, weekdayLabels } from '../../domain/trends';
import { dayKey } from '../../domain/weekly';

export function History() {
  const weekStart = useApp((s) => s.settings?.weekStartDay ?? 1);
  const [month, setMonth] = useState(() => new Date());
  const [picked, setPicked] = useState<string | null>(null);
  const y = month.getFullYear();
  const m = month.getMonth();
  const days = useLiveQuery(() => workoutsByDay(y, m), [y, m]);
  if (days === undefined) return null;
  const todayKey = dayKey(new Date());
  const list = picked ? (days[picked] ?? []) : [];
  return (
    <section className="screen">
      <BackHeader title="History" />
      <div className="row">
        <button
          aria-label="Previous month"
          onClick={() => (setMonth(addMonths(month, -1)), setPicked(null))}
        >
          ‹
        </button>
        <strong>{month.toLocaleDateString([], { month: 'long', year: 'numeric' })}</strong>
        <button
          aria-label="Next month"
          onClick={() => (setMonth(addMonths(month, 1)), setPicked(null))}
        >
          ›
        </button>
      </div>
      <div className="cal" role="grid" aria-label="Workout calendar">
        {weekdayLabels(weekStart).map((d, i) => (
          <span className="dow" key={i} aria-hidden="true">
            {d}
          </span>
        ))}
        {monthGrid(y, m, weekStart)
          .flat()
          .map((d, i) => {
            if (!d) return <span className="empty" key={i} />;
            const k = dayKey(d);
            const has = (days[k]?.length ?? 0) > 0;
            return (
              <button
                key={i}
                className={`${has ? 'has' : ''}${k === todayKey ? ' today' : ''}`}
                aria-label={`${d.toLocaleDateString([], { month: 'long', day: 'numeric' })}${has ? `, ${days[k].length} workout${days[k].length === 1 ? '' : 's'}` : ''}`}
                onClick={() => setPicked(k)}
              >
                {d.getDate()}
              </button>
            );
          })}
      </div>
      {picked && (
        <div className="card" data-testid="day-workouts">
          {list.length === 0 && <p className="muted">No workout on this day.</p>}
          {list.map((w) => (
            <Link key={w.id} className="navrow" to={`/workout/${w.id}`}>
              <span>{w.name}</span>
              <span className="muted">
                {new Date(w.startedAt).toLocaleTimeString([], {
                  hour: 'numeric',
                  minute: '2-digit',
                })}{' '}
                ›
              </span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
