import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { renderShareCard, type ShareCard } from '../lib/shareImage';
import { saveFile, slug } from '../lib/files';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  addWarmups,
  addExercise,
  addExerciseToFuture,
  addSet,
  completeSet,
  deleteExerciseScoped,
  deleteSet,
  discardWorkout,
  finishWorkout,
  loadWorkout,
  makeSuperset,
  moveExercise,
  removeSuperset,
  setExerciseNotes,
  setWorkoutNotes,
  swapExercise,
  resetToLastSession,
  uncompleteSet,
  updateSet,
  workoutSummary,
  WorkoutError,
  type FinishResult,
  type Scope,
  type WorkoutCard,
} from '../data/workouts';
import { db } from '../data/db';
import { originalProgramId, setRating, startNextCycle } from '../data/programs';
import { useApp, useUnit } from './store';
import { Sheet } from '../components/Sheet';
import { PlateSheet } from '../components/PlateSheet';
import { CoachMark } from '../components/CoachMark';
import { RestBar } from '../components/RestBar';
import { useRest, unlockAudio } from './rest';
import { useWakeLock } from './useWakeLock';
import { WeightInput } from '../components/WeightInput';
import { ExercisePicker } from '../components/ExercisePicker';
import {
  nextActiveSet,
  nextSetType,
  startsRest,
  previousFor,
  rankAlternatives,
  setLabels,
} from '../domain/logger';
import { clock } from '../domain/format';
import { displayWeight, formatWeight } from '../domain/units';
import type { Exercise, LoggedSet } from '../data/types';

function targetText(s: LoggedSet): string {
  if (s.targetRepsMin === undefined || s.setType === 'warmup') return '';
  const max = s.targetRepsMax ?? s.targetRepsMin;
  const reps = max === s.targetRepsMin ? `${max}` : `${s.targetRepsMin}-${max}`;
  const rpe = s.targetRpe != null ? `, RPE ${s.targetRpe}` : '';
  return `Target: ${reps} reps${rpe}${s.setType === 'failure' ? ', take to failure' : ''}`;
}

const RPE_OPTIONS = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];
const TYPE_NAME = { warmup: 'Warm-up', working: 'Working', drop: 'Drop set', failure: 'Failure' };

function IntInput({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (n: number) => void;
  label: string;
}) {
  const shown = String(value);
  const [text, setText] = useState(shown);
  const [synced, setSynced] = useState(shown);
  if (synced !== shown) {
    setSynced(shown);
    setText(shown);
  }
  return (
    <input
      className="num"
      aria-label={label}
      inputMode="numeric"
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = parseInt(e.target.value, 10);
        onChange(Number.isNaN(n) || n < 0 ? 0 : Math.min(n, 999));
      }}
    />
  );
}

type Pending =
  | { kind: 'swap'; weId: string; exercise: Exercise }
  | { kind: 'delete'; weId: string }
  | { kind: 'add'; exercise: Exercise };

export function WorkoutScreen() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const unit = useUnit();
  const toast = useApp((s) => s.showToast);
  const view = useLiveQuery(() => loadWorkout(id), [id]);
  const summary = useLiveQuery(() => workoutSummary(id), [id, view?.workout.endedAt]);
  const usage = useLiveQuery(async () => {
    const out: Record<string, number> = {};
    const wes = await db.workoutExercises.toArray();
    const exs = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
    for (const w of wes) {
      const e = exs.get(w.exerciseId);
      if (e) out[e.equipment] = (out[e.equipment] ?? 0) + 1;
    }
    return out;
  }, []);

  const programAlts = useLiveQuery(async () => {
    const out: Record<string, string[]> = {};
    for (const pe of await db.programExercises.toArray())
      if (pe.alternatives?.length) out[pe.id] = pe.alternatives;
    return out;
  }, []);
  const allExercises = useLiveQuery(() => db.exercises.filter((e) => !e.deletedAt).toArray(), []);
  const [now, setNow] = useState(() => Date.now());
  const [activeId, setActiveId] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [picker, setPicker] = useState<null | { mode: 'add' } | { mode: 'swap'; weId: string }>(
    null,
  );
  const [pending, setPending] = useState<Pending | null>(null);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [notesFor, setNotesFor] = useState<string | null>(null);
  const [prLine, setPrLine] = useState<string | null>(null);
  const shareImage = async (card: ShareCard, name: string) => {
    try {
      await saveFile(`lifting-${name}.png`, await renderShareCard(card), 'image/png');
    } catch (e) {
      fail(e);
    }
  };
  const [finished, setFinished] = useState<FinishResult | null>(null);

  const ended = view?.workout.endedAt != null;
  const startRest = useRest((r) => r.start);
  const stopRest = useRest((r) => r.stop);
  const restActive = useRest((r) => r.endsAt !== null);
  const [plateFor, setPlateFor] = useState<number | null>(null);
  useWakeLock(view !== undefined && view !== null && !ended);
  useEffect(() => {
    if (!view || ended) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [view, ended]);

  const cards = useMemo(() => view?.cards ?? [], [view]);
  const cardSets = useMemo(
    () =>
      cards.map((c) => ({
        id: c.we.id,
        order: c.we.order,
        supersetGroup: c.we.supersetGroup,
        sets: c.sets.map((s) => ({ id: s.id, done: s.completedAt !== null })),
      })),
    [cards],
  );

  if (view === undefined) return null;
  if (view === null)
    return (
      <section className="screen">
        <p>This workout no longer exists.</p>
        <Link to="/">Back to Train</Link>
      </section>
    );

  const { workout } = view;
  const inProgram = workout.userProgramId !== null;
  const fail = (e: unknown) =>
    toast(e instanceof WorkoutError ? e.message : 'Something went wrong');

  const toggle = async (s: LoggedSet) => {
    try {
      if (s.completedAt) {
        await uncompleteSet(s.id);
        return;
      }
      unlockAudio();
      const r = await completeSet(s.id);
      setActiveId(nextActiveSet(cardSets, s.id));
      const members = cards.map((c) => ({
        id: c.we.id,
        order: c.we.order,
        supersetGroup: c.we.supersetGroup,
      }));
      if (startsRest(members, s.workoutExerciseId) && r.restSec > 0) startRest(r.restSec);
      const card = cards.find((c) => c.we.id === s.workoutExerciseId);
      if (r.prs.length > 0 && card)
        setPrLine(
          `New record on ${card.exercise.name}: ${formatWeight(r.set.weightKg, unit)} x ${r.set.reps}`,
        );
    } catch (e) {
      fail(e);
    }
  };

  const askScope = (p: Pending) => (inProgram ? setPending(p) : void apply(p, 'today'));
  async function apply(p: Pending, scope: Scope) {
    setPending(null);
    try {
      if (p.kind === 'swap') await swapExercise(p.weId, p.exercise.id, scope);
      else if (p.kind === 'delete') await deleteExerciseScoped(p.weId, scope);
      else {
        await addExercise(workout.id, p.exercise.id);
        if (scope === 'future') await addExerciseToFuture(workout.id, p.exercise.id);
      }
    } catch (e) {
      fail(e);
    }
  }

  const doFinish = async () => {
    setConfirmFinish(false);
    stopRest();
    const r = await finishWorkout(workout.id);
    if (r.discarded) {
      toast('Nothing was logged, so the workout was discarded');
      nav('/', { replace: true });
      return;
    }
    setFinished(r);
  };

  const incomplete = cards.reduce((n, c) => n + c.sets.filter((s) => !s.completedAt).length, 0);
  const elapsed = Math.max(
    0,
    Math.round(
      ((ended ? new Date(workout.endedAt!).getTime() : now) -
        new Date(workout.startedAt).getTime()) /
        1000,
    ),
  );

  const prescribedFor = (c: WorkoutCard | undefined): Exercise[] => {
    if (!c || !allExercises || !programAlts) return [];
    const ids = [
      ...(c.we.programExerciseId ? (programAlts[c.we.programExerciseId] ?? []) : []),
      ...(c.we.swappedFromExerciseId ? [c.we.swappedFromExerciseId] : []),
    ];
    const byId = new Map(allExercises.map((e) => [e.id, e]));
    return [...new Set(ids)]
      .filter((x) => x !== c.exercise.id)
      .flatMap((x) => {
        const e = byId.get(x);
        return e && !e.archived ? [e] : [];
      });
  };

  const menuCard = cards.find((c) => c.we.id === menuFor) ?? null;
  const alternatives = (c: WorkoutCard | undefined): Exercise[] =>
    c && allExercises
      ? (rankAlternatives(c.exercise, allExercises, usage ?? {}) as Exercise[]).slice(0, 8)
      : [];

  return (
    <section className="screen workout">
      <header className="wk-head">
        <Link to="/" className="back" aria-label="Back to Train">
          ‹ Train
        </Link>
        <div className="wk-title">
          <h1>{workout.name}</h1>
          <span className="muted" data-testid="elapsed">
            {clock(elapsed)}
            {ended ? ' total' : ''}
          </span>
        </div>
        {!ended && (
          <button className="primary" onClick={() => setConfirmFinish(true)}>
            Finish
          </button>
        )}
      </header>

      {!ended && (
        <CoachMark
          ready={[true, restActive, cards.some((c) => c.sets.some((x) => x.completedAt !== null))]}
        />
      )}

      {prLine && (
        <div className="banner pr" role="status" data-testid="pr-banner">
          <span>🏆 {prLine}</span>
          <button
            className="link"
            onClick={() => void shareImage({ eyebrow: 'New record', title: prLine }, 'record')}
          >
            Save image
          </button>
          <button className="link" onClick={() => setPrLine(null)}>
            Dismiss
          </button>
        </div>
      )}

      {ended && summary && (
        <div className="card" data-testid="summary">
          <h2>Summary</h2>
          <div className="grid2">
            <div>
              <span>Time</span>
              {summary.durationMin} min
            </div>
            <div>
              <span>Sets</span>
              {summary.sets}
            </div>
            <div>
              <span>Volume</span>
              {formatWeight(summary.volumeKg, unit)}
            </div>
            <div>
              <span>Records</span>
              {summary.prs}
            </div>
          </div>
          <button
            onClick={() =>
              void shareImage(
                {
                  eyebrow: 'Workout done',
                  title: view?.workout.name ?? 'Workout',
                  stats: [
                    { label: 'Time', value: `${summary.durationMin} min` },
                    { label: 'Sets', value: String(summary.sets) },
                    { label: 'Volume', value: formatWeight(summary.volumeKg, unit) },
                    { label: 'Records', value: String(summary.prs) },
                  ],
                },
                slug(view?.workout.name ?? 'workout'),
              )
            }
          >
            Save share image
          </button>
        </div>
      )}

      {finished?.programDone && finished.userProgram && (
        <ProgramDone
          userProgramId={finished.userProgram.id}
          programId={finished.userProgram.programId}
        />
      )}

      {cards.map((c) => (
        <ExerciseCard
          key={c.we.id}
          card={c}
          unit={unit}
          activeId={activeId}
          onMenu={() => setMenuFor(c.we.id)}
          onToggle={toggle}
          nextExercise={cards.find((x) => x.we.order === c.we.order + 1)}
        />
      ))}

      {cards.length === 0 && <p className="muted">No exercises yet. Add one to get started.</p>}
      <div className="actions">
        <button onClick={() => setPicker({ mode: 'add' })}>Add exercise</button>
      </div>

      <label className="stack">
        <span className="muted">Workout notes</span>
        <textarea
          aria-label="Workout notes"
          defaultValue={workout.notes}
          onBlur={(e) => setWorkoutNotes(workout.id, e.target.value)}
        />
      </label>

      {menuCard && (
        <Sheet title={menuCard.exercise.name} onClose={() => setMenuFor(null)}>
          <div className="stack">
            <button
              onClick={() => (setPicker({ mode: 'swap', weId: menuCard.we.id }), setMenuFor(null))}
            >
              Swap exercise
            </button>
            <button onClick={() => (moveExercise(menuCard.we.id, -1), setMenuFor(null))}>
              Move up
            </button>
            <button onClick={() => (moveExercise(menuCard.we.id, 1), setMenuFor(null))}>
              Move down
            </button>
            {menuCard.we.supersetGroup === null ? (
              <button onClick={() => (makeSuperset(menuCard.we.id), setMenuFor(null))}>
                Superset with the next exercise
              </button>
            ) : (
              <button onClick={() => (removeSuperset(menuCard.we.id), setMenuFor(null))}>
                Remove from superset
              </button>
            )}
            <button onClick={() => (setNotesFor(menuCard.we.id), setMenuFor(null))}>
              Exercise notes
            </button>
            <button
              onClick={async () => {
                setMenuFor(null);
                try {
                  const n = await addWarmups(menuCard.we.id);
                  toast(
                    n > 0
                      ? `Added ${n} warm-up set${n === 1 ? '' : 's'}`
                      : 'No warm-up needed at this weight',
                  );
                } catch (e) {
                  fail(e);
                }
              }}
            >
              Add warm-up sets
            </button>
            {menuCard.exercise.equipment === 'barbell' && (
              <button
                onClick={() => {
                  const open = menuCard.sets.find((x) => !x.completedAt && x.setType !== 'warmup');
                  setPlateFor((open ?? menuCard.sets[0])?.weightKg ?? 0);
                  setMenuFor(null);
                }}
              >
                Plate calculator
              </button>
            )}
            <button
              className="danger"
              onClick={() => (askScope({ kind: 'delete', weId: menuCard.we.id }), setMenuFor(null))}
            >
              Delete exercise
            </button>
          </div>
        </Sheet>
      )}

      {notesFor && (
        <Sheet title="Exercise notes" onClose={() => setNotesFor(null)}>
          <textarea
            aria-label="Exercise notes"
            defaultValue={cards.find((c) => c.we.id === notesFor)?.we.notes ?? ''}
            onBlur={(e) => setExerciseNotes(notesFor, e.target.value)}
          />
          <button className="primary" onClick={() => setNotesFor(null)}>
            Done
          </button>
        </Sheet>
      )}

      {picker && (
        <ExercisePicker
          heading={picker.mode === 'add' ? 'Add exercise' : 'Swap exercise'}
          suggested={
            picker.mode === 'swap'
              ? alternatives(cards.find((c) => c.we.id === picker.weId))
              : undefined
          }
          prescribed={
            picker.mode === 'swap'
              ? prescribedFor(cards.find((c) => c.we.id === picker.weId))
              : undefined
          }
          onClose={() => setPicker(null)}
          onPick={(exercise) => {
            const p = picker;
            setPicker(null);
            if (p.mode === 'add') askScope({ kind: 'add', exercise });
            else askScope({ kind: 'swap', weId: p.weId, exercise });
          }}
        />
      )}

      {pending && (
        <Sheet title="Apply to" onClose={() => setPending(null)}>
          <p>
            {pending.kind === 'delete'
              ? 'Remove this exercise from'
              : pending.kind === 'swap'
                ? `Use ${pending.exercise.name} in`
                : `Add ${pending.exercise.name} to`}{' '}
            today only, or from this week on?
          </p>
          <div className="stack">
            <button className="primary" onClick={() => apply(pending, 'today')}>
              Today only
            </button>
            <button onClick={() => apply(pending, 'future')}>This and future weeks</button>
          </div>
        </Sheet>
      )}

      {plateFor !== null && <PlateSheet initialKg={plateFor} onClose={() => setPlateFor(null)} />}
      {!ended && <RestBar />}

      {confirmFinish && (
        <Sheet title="Finish workout?" onClose={() => setConfirmFinish(false)}>
          <p>
            {incomplete > 0
              ? `${incomplete} set${incomplete === 1 ? ' is' : 's are'} not done. They will be removed.`
              : 'All sets are done.'}
          </p>
          <div className="stack">
            <button className="primary" onClick={doFinish}>
              Finish workout
            </button>
            <button onClick={() => setConfirmFinish(false)}>Keep going</button>
            <button
              className="danger"
              onClick={async () => {
                await discardWorkout(workout.id);
                nav('/', { replace: true });
              }}
            >
              Discard workout
            </button>
          </div>
        </Sheet>
      )}
    </section>
  );
}

function ExerciseCard({
  card,
  unit,
  activeId,
  onMenu,
  onToggle,
  nextExercise,
}: {
  card: WorkoutCard;
  unit: 'kg' | 'lb';
  activeId: string | null;
  onMenu: () => void;
  onToggle: (s: LoggedSet) => void;
  nextExercise?: WorkoutCard;
}) {
  const { we, exercise, sets, previous } = card;
  const types = sets.map((s) => s.setType);
  const labels = setLabels(types);
  const bw = exercise.equipment === 'bodyweight';
  const paired = we.supersetGroup !== null;
  return (
    <article className={`card exercise${paired ? ' paired' : ''}`} aria-label={exercise.name}>
      <div className="ex-head">
        <div>
          <h2>
            <Link to={`/progress/exercise/${exercise.id}`} className="plain">
              {exercise.name}
            </Link>
          </h2>
          {paired && <span className="tag">Superset {we.supersetGroup}</span>}
          {we.swappedFromExerciseId && <span className="tag">Swapped</span>}
          {we.progressionNote && (
            <p className="muted note" data-testid="progression-note">
              {we.progressionNote}{' '}
              <button className="link" onClick={() => resetToLastSession(we.id)}>
                Use last session instead
              </button>
            </p>
          )}
          {we.notes && <p className="muted note">{we.notes}</p>}
        </div>
        <button onClick={onMenu} aria-label={`Options for ${exercise.name}`}>
          ⋯
        </button>
      </div>
      <div className="set-head" aria-hidden="true">
        <span>Set</span>
        <span>Previous</span>
        <span>{bw ? `+${unit}` : unit}</span>
        <span>Reps</span>
        <span>RPE</span>
        <span />
      </div>
      {sets.map((s, i) => {
        const p = previousFor(previous, types, i);
        const done = s.completedAt !== null;
        return (
          <Fragment key={s.id}>
            <div
              className={`set-row${done ? ' done' : ''}${activeId === s.id ? ' active' : ''}`}
              data-testid="set-row"
            >
              <button
                className={`set-type t-${s.setType}`}
                aria-label={`Set ${i + 1}, ${TYPE_NAME[s.setType]}. Tap to change type`}
                onClick={() => updateSet(s.id, { setType: nextSetType(s.setType) })}
              >
                {labels[i]}
              </button>
              <span className="prev muted">
                {p ? `${displayWeight(p.weightKg, unit)} x ${p.reps}` : '-'}
              </span>
              <WeightInput
                valueKg={s.weightKg}
                unit={unit}
                label={`Set ${i + 1} weight`}
                onChangeKg={(kg) => updateSet(s.id, { weightKg: kg ?? 0 })}
              />
              <IntInput
                value={s.reps}
                label={`Set ${i + 1} reps`}
                onChange={(n) => updateSet(s.id, { reps: n })}
              />
              <select
                className="rpe"
                aria-label={`Set ${i + 1} RPE`}
                value={s.rpe ?? ''}
                onChange={(e) => {
                  const v = e.target.value === '' ? null : Number(e.target.value);
                  updateSet(s.id, { rpe: v, rir: v === null ? null : Math.max(0, 10 - v) });
                }}
              >
                <option value="">-</option>
                {RPE_OPTIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <button
                className={`check${done ? ' on' : ''}`}
                aria-label={done ? `Undo set ${i + 1}` : `Complete set ${i + 1}`}
                aria-pressed={done}
                onClick={() => onToggle(s)}
              >
                ✓
              </button>
            </div>
            {targetText(s) && (
              <div className="set-target muted" data-testid="set-target">
                {targetText(s)}
              </div>
            )}
          </Fragment>
        );
      })}
      <div className="actions tight">
        <button onClick={() => addSet(we.id)}>Add set</button>
        <button onClick={() => addSet(we.id, true)}>Add drop set</button>
        {sets.length > 1 && (
          <button
            className="danger"
            onClick={() => deleteSet(sets[sets.length - 1].id)}
            aria-label="Remove last set"
          >
            Remove last set
          </button>
        )}
      </div>
      {paired && nextExercise && nextExercise.we.supersetGroup === we.supersetGroup && (
        <p className="muted note">Then {nextExercise.exercise.name}</p>
      )}
    </article>
  );
}

function ProgramDone({ userProgramId, programId }: { userProgramId: string; programId: string }) {
  const nav = useNavigate();
  const [rating, setR] = useState(0);
  const toast = useApp((s) => s.showToast);
  return (
    <div className="card" data-testid="program-done">
      <h2>Program finished</h2>
      <p>You completed every workout. How was it?</p>
      <div className="rating" role="group" aria-label="Rate this program">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            aria-label={`${n} star${n === 1 ? '' : 's'}`}
            aria-pressed={rating === n}
            onClick={async () => {
              setR(n);
              await setRating(await originalProgramId(programId), n);
            }}
          >
            {n <= rating ? '★' : '☆'}
          </button>
        ))}
      </div>
      <div className="actions">
        <button
          className="primary"
          onClick={async () => {
            await startNextCycle(userProgramId);
            toast('Started another cycle with higher training maxes');
            nav('/');
          }}
        >
          Start another cycle
        </button>
        <Link to="/programs">Pick a new program</Link>
      </div>
    </div>
  );
}
