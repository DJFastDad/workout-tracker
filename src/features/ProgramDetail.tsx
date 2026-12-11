import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  deleteProgram,
  duplicateProgram,
  exportProgramTree,
  getProgramDetail,
  setFavorite,
  setProgramNotes,
  setRating,
} from '../data/programs';
import { Sheet } from '../components/Sheet';
import { StartSheet } from './StartSheet';
import { summarizeSets, title as pretty } from '../domain/format';
import { saveFile, slug } from '../lib/files';
import { useApp } from './store';

const EQUIP_LABELS: Record<string, string> = {
  full_gym: 'Full gym',
  garage_gym: 'Garage gym',
  dumbbell_only: 'Dumbbell only',
  at_home: 'At home',
};

export function ProgramDetail() {
  const { id = '' } = useParams();
  const detail = useLiveQuery(() => getProgramDetail(id), [id]);
  const navigate = useNavigate();
  const toast = useApp((s) => s.showToast);
  const [starting, setStarting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [notes, setNotes] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  if (detail === undefined)
    return (
      <section className="screen">
        <p className="muted">Loading…</p>
      </section>
    );
  if (detail === null) {
    return (
      <section className="screen">
        <Link className="back" to="/programs">
          ‹ Programs
        </Link>
        <div className="card">
          <p>This program no longer exists.</p>
        </div>
      </section>
    );
  }
  const { program, days, muscles } = detail;
  const week0 = days.filter((d) => d.day.weekIndex === 0);
  const noteText = notes ?? program.notes;

  const onNotes = (text: string) => {
    setNotes(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setProgramNotes(program.id, text), 400);
  };

  const exportIt = async () => {
    const tree = await exportProgramTree(program.id);
    if (!tree) return;
    await saveFile(
      `${slug(program.title)}.json`,
      JSON.stringify(tree, null, 2),
      'application/json',
    );
  };
  const copy = async () => {
    const newId = await duplicateProgram(program.id);
    if (newId) {
      toast('Copy saved to Mine');
      navigate(`/programs/${newId}`);
    }
  };
  const edit = async () => {
    if (program.origin === 'seed') {
      // Built-in programs stay as shipped; edit a copy instead.
      const newId = await duplicateProgram(program.id);
      if (newId) {
        toast('Editing a copy of the built-in program');
        navigate(`/builder/${newId}`);
      }
      return;
    }
    navigate(`/builder/${program.id}`);
  };
  const remove = async () => {
    await deleteProgram(program.id);
    toast('Program deleted');
    navigate('/programs', { replace: true });
  };

  const weeks = [...new Set(days.map((d) => d.day.weekIndex))];
  const phaseFor = (w: number) => program.phases?.find((p) => w >= p.startWeek && w <= p.endWeek);

  return (
    <section className="screen">
      <Link className="back" to="/programs">
        ‹ Programs
      </Link>
      <div className="row">
        <h1 style={{ margin: 0 }}>{program.title}</h1>
        <button
          className="star"
          style={{ border: 'none', background: 'transparent', fontSize: '1.5rem' }}
          aria-pressed={program.favorite}
          aria-label={program.favorite ? 'Remove from saved' : 'Save program'}
          onClick={() => setFavorite(program.id, !program.favorite)}
        >
          {program.favorite ? '★' : '☆'}
        </button>
      </div>
      <p>{program.description}</p>
      <div className="card grid2" data-testid="overview">
        <div>
          <span>Equipment</span>
          {program.equipmentTags.map((t) => EQUIP_LABELS[t] ?? t).join(', ') || 'None'}
        </div>
        <div>
          <span>Level</span>
          {pretty(program.level)}
        </div>
        <div>
          <span>Length</span>
          {program.weeks} weeks
        </div>
        <div>
          <span>Days per week</span>
          {program.daysPerWeek}
        </div>
        <div>
          <span>Minutes per workout</span>about {program.minutesPerWorkout}
        </div>
        <div>
          <span>Goal</span>
          {pretty(program.goal)}
        </div>
        <div style={{ gridColumn: '1 / -1' }}>
          <span>Muscles worked</span>
          {muscles.map(pretty).join(', ')}
        </div>
      </div>

      <div className="actions">
        <button className="primary" onClick={() => setStarting(true)}>
          Start Program
        </button>
        <button onClick={edit}>Edit</button>
        <button onClick={copy}>Duplicate</button>
        <button onClick={exportIt}>Export JSON</button>
        <button className="danger" onClick={() => setConfirmDelete(true)}>
          Delete
        </button>
      </div>

      <div className="card">
        <div className="row">
          <strong>Your rating</strong>
          <span className="rating" role="group" aria-label="Your rating">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                aria-label={`${n} star${n > 1 ? 's' : ''}`}
                aria-pressed={program.userRating === n}
                onClick={() => setRating(program.id, program.userRating === n ? null : n)}
              >
                {(program.userRating ?? 0) >= n ? '★' : '☆'}
              </button>
            ))}
          </span>
        </div>
        <label htmlFor="notes">
          <strong>Your notes</strong>
        </label>
        <textarea
          id="notes"
          value={noteText}
          onChange={(e) => onNotes(e.target.value)}
          placeholder="Notes about this program"
        />
      </div>

      <h2>Plan</h2>
      {weeks.map((w) => {
        const ph = phaseFor(w);
        const first = ph && ph.startWeek === w;
        const dayList = days.filter((d) => d.day.weekIndex === w);
        return (
          <div key={w}>
            {first && <div className="phase">{ph.name}</div>}
            <details className="week" open={w === 0 && week0.length > 0 && weeks.length <= 1}>
              <summary>Week {w + 1}</summary>
              {dayList.map(({ day, exercises }) => (
                <div className="card" key={day.id}>
                  <strong>{day.name}</strong>
                  {day.notes && <p className="muted">{day.notes}</p>}
                  <ul className="exlist">
                    {exercises.map(({ pe, exercise, sets, alternatives }) => (
                      <li key={pe.id}>
                        <Link to={`/progress/exercise/${exercise.id}`}>{exercise.name}</Link>{' '}
                        <span className="muted">{summarizeSets(sets)}</span>
                        {alternatives.length > 0 && (
                          <div className="muted" data-testid="pe-alternatives">
                            Alternatives: {alternatives.map((a) => a.name).join(', ')}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </details>
          </div>
        );
      })}

      {starting && (
        <StartSheet
          programId={program.id}
          title={program.title}
          onClose={() => setStarting(false)}
        />
      )}
      {confirmDelete && (
        <Sheet
          title="Delete program"
          onClose={() => setConfirmDelete(false)}
          footer={
            <>
              <button onClick={() => setConfirmDelete(false)}>Cancel</button>
              <button className="primary danger" onClick={remove}>
                Delete
              </button>
            </>
          }
        >
          <p>Delete {program.title}? Workouts you already logged are kept.</p>
        </Sheet>
      )}
    </section>
  );
}
