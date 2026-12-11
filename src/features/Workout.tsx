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
import { BodyMap } from '../components/BodyMap';
import { Keypad, kpInput, type KpField } from '../components/Keypad';
import { NumField } from '../components/NumField';
import { countMuscleSets } from '../domain/muscles';
import { e1rmOfSet } from '../domain/records';
import { setVolume } from '../domain/volume';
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

function targetParts(s: LoggedSet): { reps: string; rpe: string; failure: boolean } | null {
  if (s.targetRepsMin === undefined || s.setType === 'warmup') return null;
  const max = s.targetRepsMax ?? s.targetRepsMin;
  const reps = max === s.targetRepsMin ? `${max}` : `${s.targetRepsMin}-${max}`;
  return {
    reps: `${reps} reps`,
    rpe: s.targetRpe != null ? `RPE ${s.targetRpe}` : '',
    failure: s.setType === 'failure',
  };
}

const RECORD_LINE: Record<string, (s: LoggedSet, unit: 'kg' | 'lb') => string | null> = {
  bestSet: (s, u) => `Best Set · ${formatWeight(s.weightKg, u)} × ${s.reps}`,
  e1rm: (s, u) => {
    const e = e1rmOfSet(s);
    return e === null ? null : `Estimated 1RM · ${formatWeight(e, u)}`;
  },
  maxSetVolume: (s, u) => `Max Set Volume · ${formatWeight(setVolume(s.weightKg, s.reps), u)}`,
  repsAtN: (s, u) => `Rep record · ${formatWeight(s.weightKg, u)} × ${s.reps}`,
};

interface RecordToast {
  exercise: string;
  lines: string[];
}

type Tool = 'timer' | 'plate' | 'muscle';
const TIMER_PRESETS = [30, 60, 90, 120, 180, 300];

const TYPE_NAME = { warmup: 'Warm-up', working: 'Working', drop: 'Drop set', failure: 'Failure' };

function IntInput({
  value,
  onChange,
  label,
  extra,
}: {
  value: number;
  onChange: (n: number) => void;
  label: string;
  extra?: React.InputHTMLAttributes<HTMLInputElement>;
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
      {...extra}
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
  const [recordToast, setRecordToast] = useState<RecordToast | null>(null);
  const [kp, setKp] = useState<{ setId: string; field: KpField } | null>(null);
  const [tool, setTool] = useState<Tool | null>(null);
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

  useEffect(() => {
    if (!recordToast) return;
    const t = setTimeout(() => setRecordToast(null), 6000);
    return () => clearTimeout(t);
  }, [recordToast]);

  useEffect(() => {
    // The number pad follows whichever set-row field has focus and closes when you tap elsewhere.
    const onFocus = (e: FocusEvent) => {
      const t = e.target;
      if (t instanceof HTMLInputElement && t.dataset.kp) {
        setKp({ setId: t.dataset.set ?? '', field: t.dataset.kp as KpField });
        t.closest('.set-row, .rpe-row')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
      }
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest('.keypad') || t?.closest('input[data-kp]')) return;
      const a = document.activeElement;
      if (a instanceof HTMLInputElement && a.dataset.kp) a.blur();
      setKp(null);
    };
    document.addEventListener('focusin', onFocus);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('pointerdown', onDown);
    };
  }, []);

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
      if (r.prs.length > 0 && card) {
        const lines = ['bestSet', 'e1rm', 'maxSetVolume', 'repsAtN']
          .filter((t) => r.prs.includes(t))
          .map((t) => RECORD_LINE[t](r.set, unit))
          .filter((l): l is string => l !== null);
        if (lines.length > 0) setRecordToast({ exercise: card.exercise.name, lines });
      }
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

  const kpFocus = (field: KpField) =>
    kp &&
    document
      .querySelector<HTMLInputElement>(`input[data-set="${kp.setId}"][data-kp="${field}"]`)
      ?.focus();
  const kpNext = () => {
    if (kp?.field === 'weight') return kpFocus('reps');
    const a = document.activeElement;
    if (a instanceof HTMLInputElement) a.blur();
    setKp(null);
  };
  const currentId = cards.find((c) => c.sets.some((x) => !x.completedAt))?.we.id ?? null;
  const subtitle =
    inProgram && workout.weekIndex !== undefined && workout.dayIndex !== undefined
      ? `Week ${workout.weekIndex + 1} · Day ${workout.dayIndex + 1}`
      : '';
  const muscleSets = countMuscleSets(
    cards.flatMap((c) =>
      c.sets
        .filter((x) => x.completedAt !== null)
        .map((x) => ({
          setType: x.setType,
          primary: c.exercise.primaryMuscles,
          secondary: c.exercise.secondaryMuscles,
        })),
    ),
  );
  const plateKg = (() => {
    const c = cards.find((x) => x.we.id === currentId) ?? cards[0];
    const open = c?.sets.find((x) => !x.completedAt && x.setType !== 'warmup') ?? c?.sets[0];
    return open?.weightKg ?? 0;
  })();

  const menuCard = cards.find((c) => c.we.id === menuFor) ?? null;
  const alternatives = (c: WorkoutCard | undefined): Exercise[] =>
    c && allExercises
      ? (rankAlternatives(c.exercise, allExercises, usage ?? {}) as Exercise[]).slice(0, 8)
      : [];

  return (
    <section className={`screen workout${kp ? ' kp-open' : ''}`}>
      <header className="wk-bar">
        <Link to="/" className="back" aria-label="Back to Train">
          ‹
        </Link>
        {!ended && (
          <div className="wk-tools">
            <button onClick={() => setTool('timer')} aria-label="Rest timer">
              <ToolIcon kind="timer" />
              <span>Timer</span>
            </button>
            <button onClick={() => setTool('plate')} aria-label="Plates">
              <ToolIcon kind="plate" />
              <span>Plate</span>
            </button>
            <button onClick={() => setTool('muscle')} aria-label="Muscles worked">
              <ToolIcon kind="muscle" />
              <span>Muscle</span>
            </button>
          </div>
        )}
        <span className="wk-clock" data-testid="elapsed">
          {clock(elapsed)}
          {ended ? ' total' : ''}
        </span>
        {!ended && (
          <button className="finish" onClick={() => setConfirmFinish(true)}>
            Finish
          </button>
        )}
      </header>
      <div className="wk-title">
        <h1>{workout.name}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>

      {!ended && (
        <CoachMark
          ready={[true, restActive, cards.some((c) => c.sets.some((x) => x.completedAt !== null))]}
        />
      )}

      {recordToast && (
        <div className="record-toast" role="status" data-testid="pr-banner">
          <div>
            <strong>{recordToast.exercise}</strong>
            {recordToast.lines.map((l) => (
              <span key={l}>{l}</span>
            ))}
          </div>
          <button aria-label="Dismiss" onClick={() => setRecordToast(null)}>
            ✕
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

      {cards.map((c, i) => (
        <ExerciseCard
          key={c.we.id}
          card={c}
          index={i}
          unit={unit}
          activeId={activeId}
          current={c.we.id === currentId}
          kpSetId={kp?.setId ?? null}
          onMenu={() => setMenuFor(c.we.id)}
          onSwap={() => setPicker({ mode: 'swap', weId: c.we.id })}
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
            <button onClick={() => (addSet(menuCard.we.id, true), setMenuFor(null))}>
              Add drop set
            </button>
            {menuCard.sets.length > 1 && (
              <button
                onClick={() => (
                  deleteSet(menuCard.sets[menuCard.sets.length - 1].id),
                  setMenuFor(null)
                )}
              >
                Remove last set
              </button>
            )}
            <Link className="btn" to={`/progress/exercise/${menuCard.exercise.id}`}>
              Exercise history
            </Link>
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
          confirmLabel={picker.mode === 'swap' ? 'Swap Exercise' : undefined}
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
        <Sheet title="Save for future weeks?" onClose={() => setPending(null)} center>
          <p>
            {pending.kind === 'delete'
              ? 'Would you like to remove this exercise from all same day workouts in future weeks?'
              : pending.kind === 'swap'
                ? `Would you like to use ${pending.exercise.name} for all same day workouts in future weeks?`
                : `Would you like to add ${pending.exercise.name} to all same day workouts in future weeks?`}
          </p>
          <div className="stack">
            <button className="primary" onClick={() => apply(pending, 'future')}>
              This and Future Workouts
            </button>
            <button onClick={() => apply(pending, 'today')}>Just This Workout</button>
          </div>
        </Sheet>
      )}

      {tool === 'timer' && (
        <Sheet title="Rest timer" onClose={() => setTool(null)}>
          <div className="grid3">
            {TIMER_PRESETS.map((sec) => (
              <button
                key={sec}
                onClick={() => {
                  unlockAudio();
                  startRest(sec);
                  setTool(null);
                }}
              >
                {clock(sec)}
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {tool === 'plate' && <PlateSheet initialKg={plateKg} onClose={() => setTool(null)} />}
      {tool === 'muscle' && (
        <Sheet title="Muscles worked today" onClose={() => setTool(null)}>
          <BodyMap sets={muscleSets} />
          <p className="muted">
            Completed working sets in this workout. Colours compare against your weekly target, so
            one workout will mostly read as below target.
          </p>
        </Sheet>
      )}

      {plateFor !== null && <PlateSheet initialKg={plateFor} onClose={() => setPlateFor(null)} />}
      {!ended && <RestBar />}

      {kp && (
        <Keypad
          field={kp.field}
          unit={unit}
          nextLabel={kp.field === 'weight' ? 'Next' : 'Done'}
          onField={kpFocus}
          onNext={kpNext}
        />
      )}

      {confirmFinish && (
        <Sheet title="Confirm Complete" onClose={() => setConfirmFinish(false)} center>
          <p>
            {incomplete > 0
              ? `You have ${incomplete} incomplete set${incomplete === 1 ? '' : 's'}. Are you sure you want to complete the workout? Incomplete sets will be removed.`
              : 'All sets are done. Complete the workout?'}
          </p>
          <div className="two">
            <button
              className="danger"
              onClick={async () => {
                await discardWorkout(workout.id);
                nav('/', { replace: true });
              }}
            >
              Discard Workout
            </button>
            <button className="primary" onClick={doFinish}>
              Confirm
            </button>
          </div>
        </Sheet>
      )}
    </section>
  );
}

function ToolIcon({ kind }: { kind: Tool }) {
  const common = {
    width: 22,
    height: 22,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    'aria-hidden': true,
  } as const;
  if (kind === 'timer')
    return (
      <svg {...common}>
        <circle cx="12" cy="13.5" r="7.5" />
        <path d="M12 9.5v4l2.5 1.5M9.5 3h5" strokeLinecap="round" />
      </svg>
    );
  if (kind === 'plate')
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="8.5" />
        <circle cx="12" cy="12" r="2.5" />
      </svg>
    );
  return (
    <svg {...common}>
      <circle cx="12" cy="6" r="2.8" />
      <path d="M6 20v-7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v7M12 11v9" strokeLinecap="round" />
    </svg>
  );
}

function ExerciseCard({
  card,
  index,
  unit,
  activeId,
  current,
  kpSetId,
  onMenu,
  onSwap,
  onToggle,
  nextExercise,
}: {
  card: WorkoutCard;
  index: number;
  unit: 'kg' | 'lb';
  activeId: string | null;
  current: boolean;
  kpSetId: string | null;
  onMenu: () => void;
  onSwap: () => void;
  onToggle: (s: LoggedSet) => void;
  nextExercise?: WorkoutCard;
}) {
  const { we, exercise, sets, previous } = card;
  const types = sets.map((s) => s.setType);
  const labels = setLabels(types);
  const bw = exercise.equipment === 'bodyweight';
  const paired = we.supersetGroup !== null;
  const allDone = sets.length > 0 && sets.every((s) => s.completedAt !== null);
  // Open while sets remain; folds when the last one is checked. Tapping the header overrides until that changes.
  const [manual, setManual] = useState<boolean | null>(null);
  const [lastDone, setLastDone] = useState(allDone);
  if (lastDone !== allDone) {
    setLastDone(allDone);
    setManual(null);
  }
  const open = manual ?? !allDone;
  const [touched, setTouched] = useState<ReadonlySet<string>>(() => new Set());
  const touch = (id: string) => setTouched((t) => (t.has(id) ? t : new Set(t).add(id)));
  const cue = exercise.instructions?.trim();
  return (
    <article
      className={`card exercise${paired ? ' paired' : ''}${current ? ' current' : ''}${open ? '' : ' folded'}`}
      aria-label={exercise.name}
    >
      <button className="ex-toggle" aria-expanded={open} onClick={() => setManual(!open)}>
        <span className="ex-num">{allDone ? '✓' : index + 1}</span>
        <span className="ex-name">{exercise.name}</span>
        <span className="chev" aria-hidden="true">
          {open ? '⌃' : '⌄'}
        </span>
      </button>
      {open && (
        <>
          {(paired || we.swappedFromExerciseId) && (
            <div>
              {paired && <span className="tag">Superset {we.supersetGroup}</span>}
              {we.swappedFromExerciseId && <span className="tag">Swapped</span>}
            </div>
          )}
          {cue && <p className="cue">{cue}</p>}
          {we.progressionNote && (
            <p className="muted note" data-testid="progression-note">
              {we.progressionNote}{' '}
              <button className="link" onClick={() => resetToLastSession(we.id)}>
                Use last session instead
              </button>
            </p>
          )}
          {we.notes && <p className="muted note">{we.notes}</p>}
          <div className="set-head" aria-hidden="true">
            <span>Set</span>
            <span>Previous</span>
            <span>Target</span>
            <span>{bw ? `+${unit}` : unit}</span>
            <span>Reps</span>
            <span />
          </div>
          {sets.map((s, i) => {
            const p = previousFor(previous, types, i);
            const done = s.completedAt !== null;
            const tp = targetParts(s);
            return (
              <Fragment key={s.id}>
                <div
                  className={`set-row${done ? ' done' : ''}${activeId === s.id ? ' active' : ''}${touched.has(s.id) ? ' typed' : ''}`}
                  data-testid="set-row"
                >
                  <div className="setcell">
                    <button
                      className={`set-type t-${s.setType}`}
                      aria-label={`Set ${i + 1}, ${TYPE_NAME[s.setType]}. Tap to change type`}
                      onClick={() => updateSet(s.id, { setType: nextSetType(s.setType) })}
                    >
                      {labels[i]}
                    </button>
                    {done && s.isPr && (
                      <span className="pr-badge" title="Personal record">
                        PR
                      </span>
                    )}
                  </div>
                  <span className="prev muted">
                    {p ? `${displayWeight(p.weightKg, unit)}${unit}×${p.reps}` : '-'}
                  </span>
                  {tp ? (
                    <span className="tgt" data-testid="set-target">
                      <span>{tp.reps}</span> {tp.rpe && <span>{tp.rpe}</span>}
                      {tp.failure && <span>to failure</span>}
                    </span>
                  ) : (
                    <span className="tgt muted">-</span>
                  )}
                  <div className="pair">
                    <WeightInput
                      valueKg={s.weightKg}
                      unit={unit}
                      label={`Set ${i + 1} weight`}
                      extra={kpInput('weight', s.id)}
                      onChangeKg={(kg) => {
                        touch(s.id);
                        updateSet(s.id, { weightKg: kg ?? 0 });
                      }}
                    />
                    <IntInput
                      value={s.reps}
                      label={`Set ${i + 1} reps`}
                      extra={kpInput('reps', s.id)}
                      onChange={(n) => {
                        touch(s.id);
                        updateSet(s.id, { reps: n });
                      }}
                    />
                  </div>
                  <button
                    className={`check${done ? ' on' : ''}`}
                    aria-label={done ? `Undo set ${i + 1}` : `Complete set ${i + 1}`}
                    aria-pressed={done}
                    onClick={() => onToggle(s)}
                  >
                    ✓
                  </button>
                </div>
                {(kpSetId === s.id || s.rpe !== null) && (
                  <div className="rpe-row">
                    <span className="muted">RPE</span>
                    <NumField
                      value={s.rpe}
                      decimal
                      min={1}
                      max={10}
                      label={`Set ${i + 1} RPE`}
                      extra={kpInput('rpe', s.id)}
                      onChange={(v) =>
                        updateSet(s.id, { rpe: v, rir: v === null ? null : Math.max(0, 10 - v) })
                      }
                    />
                  </div>
                )}
              </Fragment>
            );
          })}
          <div className="ex-foot">
            <button onClick={() => addSet(we.id)}>Add set</button>
            <button onClick={onSwap} aria-label="Swap exercise">
              Swap
            </button>
            <button onClick={onMenu} aria-label={`Options for ${exercise.name}`}>
              ⋯
            </button>
          </div>
          {paired && nextExercise && nextExercise.we.supersetGroup === we.supersetGroup && (
            <p className="muted note">Then {nextExercise.exercise.name}</p>
          )}
        </>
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
