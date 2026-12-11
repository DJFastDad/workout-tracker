import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../data/db';
import { exportProgramTree, saveBuiltProgram } from '../data/programs';
import type { ProgramTree, TreeExercise, TreeSet } from '../data/programTree';
import {
  addDay,
  addExercise,
  addWeek,
  copyExerciseToWeeks,
  copyWeek,
  dayCount,
  defaultSet,
  duplicateDay,
  emptyTree,
  findDay,
  moveDay,
  moveExercise,
  removeDay,
  removeExercise,
  removeLastWeek,
  renameDay,
  replaceExerciseSets,
  setDayNotes,
  setPhases,
  setWeekPrescription,
  toggleSuperset,
  updateExercise,
  weekCount,
} from '../domain/builder';
import { summarizeSets, title as pretty } from '../domain/format';
import { Sheet } from '../components/Sheet';
import { Chip } from '../components/Chip';
import { NumField } from '../components/NumField';
import { WeightInput } from '../components/WeightInput';
import { ExercisePicker } from '../components/ExercisePicker';
import {
  EQUIPMENT_TAGS,
  GOALS,
  LEVELS,
  LOAD_TYPES,
  PROGRESSION_TYPES,
  SET_TYPES,
} from '../config/vocab';
import { RPE_VALUES } from '../domain/e1rm';
import { useApp, useUnit } from './store';
import type { Exercise } from '../data/types';

const LOAD_LABEL: Record<string, string> = {
  absolute: 'Weight',
  pct1rm: '% of max',
  rpe: 'RPE',
  bodyweight: 'Bodyweight',
};

export function Builder() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useApp((s) => s.showToast);
  const [tree, setTree] = useState<ProgramTree | null>(null);
  const [week, setWeek] = useState(0);
  const [view, setView] = useState<'plan' | 'table'>('plan');
  const [scope, setScope] = useState<'week' | 'all'>('all');
  const [picker, setPicker] = useState<number | null>(null);
  const [editing, setEditing] = useState<{ day: number; index: number } | null>(null);
  const [copyOpen, setCopyOpen] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const exercises = useLiveQuery(() => db.exercises.filter((e) => !e.deletedAt).toArray(), []);

  useEffect(() => {
    let live = true;
    (async () => {
      const t = id ? await exportProgramTree(id) : emptyTree();
      if (live) setTree(t);
    })();
    return () => {
      live = false;
    };
  }, [id]);

  const byKey = useMemo(() => {
    const m = new Map<string, Exercise>();
    for (const e of exercises ?? []) {
      if (e.seedKey) m.set(e.seedKey, e);
      m.set(e.name, e);
    }
    return m;
  }, [exercises]);

  if (!tree || !exercises) return null;
  const weeks = weekCount(tree);
  const days = dayCount(tree);
  const w = Math.min(week, weeks - 1);
  const change = (next: ProgramTree) => {
    setTree(next);
    setDirty(true);
    setErrors([]);
  };
  const nameOf = (key: string) => byKey.get(key)?.name ?? key;
  const set = <K extends keyof ProgramTree>(k: K, v: ProgramTree[K]) => change({ ...tree, [k]: v });

  const save = async () => {
    try {
      const savedId = await saveBuiltProgram(id ?? null, tree);
      setDirty(false);
      toast('Program saved');
      nav(`/programs/${savedId}`, { replace: true });
    } catch (e) {
      setErrors([e instanceof Error ? e.message : 'Could not save']);
    }
  };

  const keyOfExercise = (e: Exercise) => e.seedKey ?? e.name;
  const cur = editing ? findDay(tree, w, editing.day)?.exercises[editing.index] : undefined;

  return (
    <section className="screen">
      <header className="wk-head">
        <Link
          to={id ? `/programs/${id}` : '/programs'}
          className="back"
          onClick={(e) => {
            if (dirty && !window.confirm('Leave without saving your changes?')) e.preventDefault();
          }}
        >
          ‹ Back
        </Link>
        <div className="wk-title">
          <h1>{id ? 'Edit program' : 'New program'}</h1>
        </div>
        <button className="primary" onClick={save}>
          Save
        </button>
      </header>

      {errors.length > 0 && (
        <div className="banner" role="alert">
          {errors.map((e) => (
            <p key={e}>{e}</p>
          ))}
        </div>
      )}

      <div className="card stack">
        <label>
          Title
          <input
            className="text"
            value={tree.title}
            onChange={(e) => set('title', e.target.value)}
          />
        </label>
        <label>
          Description
          <textarea value={tree.description} onChange={(e) => set('description', e.target.value)} />
        </label>
        <div>
          <span className="muted">Goal</span>
          <div className="seg" role="group" aria-label="Goal">
            {GOALS.map((g) => (
              <button key={g} aria-pressed={tree.goal === g} onClick={() => set('goal', g)}>
                {pretty(g)}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className="muted">Level</span>
          <div className="seg" role="group" aria-label="Level">
            {LEVELS.map((g) => (
              <button key={g} aria-pressed={tree.level === g} onClick={() => set('level', g)}>
                {pretty(g)}
              </button>
            ))}
          </div>
        </div>
        <label>
          Minutes per workout
          <NumField
            label="Minutes per workout"
            value={tree.minutesPerWorkout}
            min={5}
            max={240}
            onChange={(n) => set('minutesPerWorkout', n ?? 60)}
          />
        </label>
        <div>
          <span className="muted">Equipment</span>
          <div className="chips">
            {EQUIPMENT_TAGS.map((t) => (
              <Chip
                key={t}
                on={tree.equipmentTags.includes(t)}
                onClick={() =>
                  set(
                    'equipmentTags',
                    tree.equipmentTags.includes(t)
                      ? tree.equipmentTags.filter((x) => x !== t)
                      : [...tree.equipmentTags, t],
                  )
                }
              >
                {pretty(t)}
              </Chip>
            ))}
          </div>
        </div>
      </div>

      <div className="card">
        <h2>Weeks</h2>
        <div className="chips scroll" role="group" aria-label="Weeks">
          {Array.from({ length: weeks }, (_, i) => (
            <Chip key={i} on={i === w} onClick={() => setWeek(i)}>
              W{i + 1}
            </Chip>
          ))}
        </div>
        <div className="actions">
          <button onClick={() => (change(addWeek(tree)), setWeek(weeks))}>Add week</button>
          <button
            disabled={weeks <= 1}
            onClick={() => (change(removeLastWeek(tree)), setWeek(Math.min(w, weeks - 2)))}
          >
            Remove last week
          </button>
          <button disabled={weeks <= 1} onClick={() => setCopyOpen(true)}>
            Copy week {w + 1} to...
          </button>
        </div>
        <PhaseEditor tree={tree} weeks={weeks} onChange={change} />
      </div>

      <div className="seg" role="group" aria-label="Builder view">
        <button aria-pressed={view === 'plan'} onClick={() => setView('plan')}>
          Plan
        </button>
        <button aria-pressed={view === 'table'} onClick={() => setView('table')}>
          Week by week
        </button>
      </div>

      {view === 'plan' && (
        <>
          {weeks > 1 && (
            <div className="row">
              <span className="muted">Adding or removing exercises applies to</span>
              <div className="seg" role="group" aria-label="Scope">
                <button aria-pressed={scope === 'week'} onClick={() => setScope('week')}>
                  Week {w + 1}
                </button>
                <button aria-pressed={scope === 'all'} onClick={() => setScope('all')}>
                  All weeks
                </button>
              </div>
            </div>
          )}
          {Array.from({ length: days }, (_, d) => {
            const day = findDay(tree, w, d);
            if (!day) return null;
            return (
              <article className="card" key={d} aria-label={`Day ${d + 1}`}>
                <div className="row">
                  <input
                    className="text"
                    aria-label={`Day ${d + 1} name`}
                    value={day.name}
                    onChange={(e) => change(renameDay(tree, w, d, e.target.value, true))}
                  />
                </div>
                <div className="actions tight">
                  <button
                    aria-label={`Move day ${d + 1} up`}
                    disabled={d === 0}
                    onClick={() => change(moveDay(tree, d, -1))}
                  >
                    ▲
                  </button>
                  <button
                    aria-label={`Move day ${d + 1} down`}
                    disabled={d === days - 1}
                    onClick={() => change(moveDay(tree, d, 1))}
                  >
                    ▼
                  </button>
                  <button onClick={() => change(duplicateDay(tree, d))}>Duplicate day</button>
                  <button
                    className="danger"
                    disabled={days <= 1}
                    onClick={() => change(removeDay(tree, d))}
                  >
                    Delete day
                  </button>
                </div>
                {day.exercises.length === 0 && <p className="muted">No exercises yet.</p>}
                {day.exercises.map((ex, i) => (
                  <div className="brow" key={i} data-testid="builder-exercise">
                    <button className="bname" onClick={() => setEditing({ day: d, index: i })}>
                      <strong>{nameOf(ex.exercise)}</strong>
                      <span className="muted">
                        {summarizeSets(ex.sets.map((s) => ({ ...s, restSec: s.restSec })))}
                        {ex.supersetGroup !== null ? ` · superset ${ex.supersetGroup}` : ''}
                        {ex.progressionRule.type !== 'none' ? ` · ${ex.progressionRule.type}` : ''}
                      </span>
                    </button>
                    <button
                      aria-label={`Move ${nameOf(ex.exercise)} up`}
                      disabled={i === 0}
                      onClick={() => change(moveExercise(tree, w, d, i, -1))}
                    >
                      ▲
                    </button>
                    <button
                      aria-label={`Move ${nameOf(ex.exercise)} down`}
                      disabled={i === day.exercises.length - 1}
                      onClick={() => change(moveExercise(tree, w, d, i, 1))}
                    >
                      ▼
                    </button>
                    <button
                      className="danger"
                      aria-label={`Remove ${nameOf(ex.exercise)}`}
                      onClick={() => change(removeExercise(tree, w, d, i, scope === 'all'))}
                    >
                      ✕
                    </button>
                  </div>
                ))}
                <div className="actions">
                  <button onClick={() => setPicker(d)}>Add exercise</button>
                </div>
                <label className="stack">
                  <span className="muted">Day notes (this week)</span>
                  <textarea
                    aria-label={`Day ${d + 1} notes`}
                    value={day.notes ?? ''}
                    onChange={(e) => change(setDayNotes(tree, w, d, e.target.value))}
                  />
                </label>
              </article>
            );
          })}
          <div className="actions">
            <button onClick={() => change(addDay(tree))}>Add day</button>
          </div>
        </>
      )}

      {view === 'table' && (
        <WeekTable tree={tree} weeks={weeks} days={days} nameOf={nameOf} onChange={change} />
      )}

      {picker !== null && (
        <ExercisePicker
          heading="Add exercise"
          onClose={() => setPicker(null)}
          onPick={(e) => {
            change(addExercise(tree, w, picker, keyOfExercise(e), scope === 'all'));
            setPicker(null);
          }}
        />
      )}

      {copyOpen && (
        <CopyWeekSheet
          weeks={weeks}
          from={w}
          onClose={() => setCopyOpen(false)}
          onCopy={(to) => (change(copyWeek(tree, w, to)), setCopyOpen(false))}
        />
      )}

      {editing && cur && (
        <ExerciseEditor
          key={`${w}-${editing.day}-${editing.index}`}
          ex={cur}
          name={nameOf(cur.exercise)}
          weeks={weeks}
          week={w}
          hasNext={(findDay(tree, w, editing.day)?.exercises.length ?? 0) > editing.index + 1}
          onClose={() => setEditing(null)}
          onPatch={(p) => change(updateExercise(tree, w, editing.day, editing.index, p))}
          onSets={(sets) => change(replaceExerciseSets(tree, w, editing.day, editing.index, sets))}
          onSuperset={() => change(toggleSuperset(tree, w, editing.day, editing.index))}
          onCopyAll={() =>
            change(
              copyExerciseToWeeks(
                tree,
                w,
                editing.day,
                editing.index,
                Array.from({ length: weeks }, (_, i) => i),
              ),
            )
          }
        />
      )}
    </section>
  );
}

function PhaseEditor({
  tree,
  weeks,
  onChange,
}: {
  tree: ProgramTree;
  weeks: number;
  onChange: (t: ProgramTree) => void;
}) {
  const phases = tree.phases ?? [];
  const update = (i: number, p: Partial<(typeof phases)[number]>) =>
    onChange(
      setPhases(
        tree,
        phases.map((x, k) => (k === i ? { ...x, ...p } : x)),
      ),
    );
  return (
    <details>
      <summary style={{ minHeight: 44, display: 'flex', alignItems: 'center' }}>
        Phases ({phases.length})
      </summary>
      {phases.map((p, i) => (
        <div className="stack" key={i} style={{ marginBottom: 10 }}>
          <input
            className="text"
            aria-label={`Phase ${i + 1} name`}
            value={p.name}
            onChange={(e) => update(i, { name: e.target.value })}
          />
          <div className="row">
            <label className="muted">
              From week
              <select
                aria-label={`Phase ${i + 1} first week`}
                value={p.startWeek}
                onChange={(e) => update(i, { startWeek: Number(e.target.value) })}
              >
                {Array.from({ length: weeks }, (_, k) => (
                  <option key={k} value={k}>
                    {k + 1}
                  </option>
                ))}
              </select>
            </label>
            <label className="muted">
              To week
              <select
                aria-label={`Phase ${i + 1} last week`}
                value={p.endWeek}
                onChange={(e) => update(i, { endWeek: Number(e.target.value) })}
              >
                {Array.from({ length: weeks }, (_, k) => (
                  <option key={k} value={k}>
                    {k + 1}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="danger"
              onClick={() =>
                onChange(
                  setPhases(
                    tree,
                    phases.filter((_, k) => k !== i),
                  ),
                )
              }
            >
              Remove
            </button>
          </div>
        </div>
      ))}
      <button
        onClick={() =>
          onChange(
            setPhases(tree, [
              ...phases,
              { name: `Phase ${phases.length + 1}`, startWeek: 0, endWeek: weeks - 1 },
            ]),
          )
        }
      >
        Add phase
      </button>
    </details>
  );
}

function CopyWeekSheet({
  weeks,
  from,
  onClose,
  onCopy,
}: {
  weeks: number;
  from: number;
  onClose: () => void;
  onCopy: (to: number[]) => void;
}) {
  const [picked, setPicked] = useState<number[]>([]);
  return (
    <Sheet title={`Copy week ${from + 1} to`} onClose={onClose}>
      <p className="muted">The chosen weeks are replaced by a copy of week {from + 1}.</p>
      <div className="chips">
        {Array.from({ length: weeks }, (_, i) =>
          i === from ? null : (
            <Chip
              key={i}
              on={picked.includes(i)}
              onClick={() =>
                setPicked(picked.includes(i) ? picked.filter((x) => x !== i) : [...picked, i])
              }
            >
              Week {i + 1}
            </Chip>
          ),
        )}
      </div>
      <div className="actions">
        <button
          onClick={() =>
            setPicked(Array.from({ length: weeks }, (_, i) => i).filter((i) => i !== from))
          }
        >
          All other weeks
        </button>
        <button className="primary" disabled={picked.length === 0} onClick={() => onCopy(picked)}>
          Copy
        </button>
      </div>
    </Sheet>
  );
}

function ExerciseEditor({
  ex,
  name,
  weeks,
  week,
  hasNext,
  onClose,
  onPatch,
  onSets,
  onSuperset,
  onCopyAll,
}: {
  ex: TreeExercise;
  name: string;
  weeks: number;
  week: number;
  hasNext: boolean;
  onClose: () => void;
  onPatch: (p: Partial<TreeExercise>) => void;
  onSets: (s: TreeSet[]) => void;
  onSuperset: () => void;
  onCopyAll: () => void;
}) {
  const unit = useUnit();
  const rule = ex.progressionRule;
  const upd = (i: number, p: Partial<TreeSet>) =>
    onSets(ex.sets.map((s, k) => (k === i ? { ...s, ...p } : s)));
  return (
    <Sheet title={name} onClose={onClose}>
      <div className="stack">
        <label>
          Notes
          <textarea
            aria-label="Exercise notes"
            value={ex.notes}
            onChange={(e) => onPatch({ notes: e.target.value })}
          />
        </label>
        <label>
          Progression
          <select
            aria-label="Progression rule"
            value={rule.type}
            onChange={(e) =>
              onPatch({ progressionRule: { type: e.target.value as typeof rule.type } })
            }
          >
            {PROGRESSION_TYPES.map((p) => (
              <option key={p} value={p}>
                {pretty(p)}
              </option>
            ))}
          </select>
        </label>
        {rule.type !== 'none' && (
          <label>
            Increment (kg, blank for the default)
            <NumField
              label="Increment in kg"
              decimal
              value={rule.incrementKg ?? null}
              onChange={(n) =>
                onPatch({ progressionRule: { ...rule, incrementKg: n ?? undefined } })
              }
            />
          </label>
        )}
        {rule.type === 'double' && (
          <div className="row">
            <label>
              Rep range from
              <NumField
                label="Rep range minimum"
                value={rule.repMin ?? null}
                onChange={(n) => onPatch({ progressionRule: { ...rule, repMin: n ?? undefined } })}
              />
            </label>
            <label>
              to
              <NumField
                label="Rep range maximum"
                value={rule.repMax ?? null}
                onChange={(n) => onPatch({ progressionRule: { ...rule, repMax: n ?? undefined } })}
              />
            </label>
          </div>
        )}
        <button onClick={onSuperset} disabled={ex.supersetGroup === null && !hasNext}>
          {ex.supersetGroup === null
            ? 'Superset with the next exercise'
            : `Remove from superset ${ex.supersetGroup}`}
        </button>

        <h3>Sets</h3>
        {ex.sets.map((s, i) => (
          <div className="setedit" key={i} data-testid="set-editor">
            <div className="row">
              <strong>Set {i + 1}</strong>
              <div className="actions tight">
                <button
                  aria-label={`Duplicate set ${i + 1}`}
                  onClick={() =>
                    onSets([...ex.sets.slice(0, i + 1), { ...s }, ...ex.sets.slice(i + 1)])
                  }
                >
                  Copy
                </button>
                <button
                  className="danger"
                  aria-label={`Remove set ${i + 1}`}
                  disabled={ex.sets.length <= 1}
                  onClick={() => onSets(ex.sets.filter((_, k) => k !== i))}
                >
                  ✕
                </button>
              </div>
            </div>
            <div className="grid3">
              <label>
                Type
                <select
                  aria-label={`Set ${i + 1} type`}
                  value={s.setType}
                  onChange={(e) => upd(i, { setType: e.target.value as TreeSet['setType'] })}
                >
                  {SET_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {pretty(t)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Reps min
                <NumField
                  label={`Set ${i + 1} reps min`}
                  min={1}
                  max={100}
                  value={s.repsMin}
                  onChange={(n) =>
                    upd(i, { repsMin: n ?? 1, repsMax: Math.max(s.repsMax, n ?? 1) })
                  }
                />
              </label>
              <label>
                Reps max
                <NumField
                  label={`Set ${i + 1} reps max`}
                  min={1}
                  max={100}
                  value={s.repsMax}
                  onChange={(n) => upd(i, { repsMax: Math.max(n ?? s.repsMin, s.repsMin) })}
                />
              </label>
              <label>
                Load
                <select
                  aria-label={`Set ${i + 1} load type`}
                  value={s.loadType}
                  onChange={(e) =>
                    upd(i, { loadType: e.target.value as TreeSet['loadType'], loadValue: null })
                  }
                >
                  {LOAD_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {LOAD_LABEL[t]}
                    </option>
                  ))}
                </select>
              </label>
              {s.loadType === 'absolute' && (
                <label>
                  Weight
                  <WeightInput
                    valueKg={s.loadValue}
                    unit={unit}
                    label={`Set ${i + 1} weight`}
                    onChangeKg={(kg) => upd(i, { loadValue: kg })}
                  />
                </label>
              )}
              {s.loadType === 'pct1rm' && (
                <label>
                  Percent
                  <NumField
                    label={`Set ${i + 1} percent`}
                    decimal
                    min={1}
                    max={150}
                    value={s.loadValue}
                    onChange={(n) => upd(i, { loadValue: n })}
                  />
                </label>
              )}
              {(s.loadType === 'rpe' || s.loadType === 'pct1rm' || s.loadType === 'absolute') && (
                <label>
                  RPE
                  <select
                    aria-label={`Set ${i + 1} RPE target`}
                    value={s.rpeTarget ?? ''}
                    onChange={(e) =>
                      upd(i, { rpeTarget: e.target.value === '' ? null : Number(e.target.value) })
                    }
                  >
                    <option value="">-</option>
                    {RPE_VALUES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Rest (sec)
                <NumField
                  label={`Set ${i + 1} rest`}
                  max={1800}
                  value={s.restSec}
                  onChange={(n) => upd(i, { restSec: n })}
                />
              </label>
            </div>
          </div>
        ))}
        <button
          onClick={() => onSets([...ex.sets, { ...(ex.sets[ex.sets.length - 1] ?? defaultSet()) }])}
        >
          Add set
        </button>
        {weeks > 1 && <button onClick={onCopyAll}>Copy this exercise to all weeks</button>}
        <p className="muted">
          Editing week {week + 1}. Use the week by week view to give each week its own numbers.
        </p>
      </div>
    </Sheet>
  );
}

function WeekTable({
  tree,
  weeks,
  days,
  nameOf,
  onChange,
}: {
  tree: ProgramTree;
  weeks: number;
  days: number;
  nameOf: (key: string) => string;
  onChange: (t: ProgramTree) => void;
}) {
  const unit = useUnit();
  const [day, setDay] = useState(0);
  const d0 = findDay(tree, 0, day);
  return (
    <div data-testid="week-table">
      <label className="stack">
        <span className="muted">Day</span>
        <select aria-label="Day" value={day} onChange={(e) => setDay(Number(e.target.value))}>
          {Array.from({ length: days }, (_, i) => (
            <option key={i} value={i}>
              {findDay(tree, 0, i)?.name ?? `Day ${i + 1}`}
            </option>
          ))}
        </select>
      </label>
      {(d0?.exercises ?? []).map((_, i) => (
        <article className="card" key={i}>
          <h2>{nameOf(d0!.exercises[i].exercise)}</h2>
          {Array.from({ length: weeks }, (_, w) => {
            const ex = findDay(tree, w, day)?.exercises[i];
            if (!ex) return null;
            const working = ex.sets.filter((s) => s.setType !== 'warmup');
            const f = working[0] ?? defaultSet();
            const nm = nameOf(ex.exercise);
            const apply = (
              p: Partial<{
                sets: number;
                repsMin: number;
                repsMax: number;
                loadType: TreeSet['loadType'];
                loadValue: number | null;
                rpeTarget: number | null;
              }>,
            ) =>
              onChange(
                setWeekPrescription(tree, w, day, i, {
                  sets: working.length || 1,
                  repsMin: f.repsMin,
                  repsMax: f.repsMax,
                  loadType: f.loadType,
                  loadValue: f.loadValue,
                  rpeTarget: f.rpeTarget,
                  ...p,
                }),
              );
            return (
              <div className="weekrow" key={w}>
                <strong>Week {w + 1}</strong>
                <div className="grid3">
                  <label>
                    Sets
                    <NumField
                      label={`Week ${w + 1} sets for ${nm}`}
                      min={1}
                      max={20}
                      value={working.length || 1}
                      onChange={(n) => apply({ sets: n ?? 1 })}
                    />
                  </label>
                  <label>
                    Reps min
                    <NumField
                      label={`Week ${w + 1} reps min for ${nm}`}
                      min={1}
                      max={100}
                      value={f.repsMin}
                      onChange={(n) => apply({ repsMin: n ?? 1 })}
                    />
                  </label>
                  <label>
                    Reps max
                    <NumField
                      label={`Week ${w + 1} reps max for ${nm}`}
                      min={1}
                      max={100}
                      value={f.repsMax}
                      onChange={(n) => apply({ repsMax: n ?? f.repsMin })}
                    />
                  </label>
                  <label>
                    Load
                    <select
                      aria-label={`Week ${w + 1} load type for ${nm}`}
                      value={f.loadType}
                      onChange={(e) =>
                        apply({ loadType: e.target.value as TreeSet['loadType'], loadValue: null })
                      }
                    >
                      {LOAD_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {LOAD_LABEL[t]}
                        </option>
                      ))}
                    </select>
                  </label>
                  {f.loadType === 'absolute' && (
                    <label>
                      Weight
                      <WeightInput
                        valueKg={f.loadValue}
                        unit={unit}
                        label={`Week ${w + 1} weight for ${nm}`}
                        onChangeKg={(kg) => apply({ loadValue: kg })}
                      />
                    </label>
                  )}
                  {f.loadType === 'pct1rm' && (
                    <label>
                      Percent
                      <NumField
                        label={`Week ${w + 1} percent for ${nm}`}
                        decimal
                        min={1}
                        max={150}
                        value={f.loadValue}
                        onChange={(n) => apply({ loadValue: n })}
                      />
                    </label>
                  )}
                  <label>
                    RPE
                    <select
                      aria-label={`Week ${w + 1} RPE for ${nm}`}
                      value={f.rpeTarget ?? ''}
                      onChange={(e) =>
                        apply({ rpeTarget: e.target.value === '' ? null : Number(e.target.value) })
                      }
                    >
                      <option value="">-</option>
                      {RPE_VALUES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            );
          })}
        </article>
      ))}
      {(d0?.exercises.length ?? 0) === 0 && (
        <p className="muted">Add exercises to this day in the Plan view first.</p>
      )}
      <p className="muted">
        Each row sets every working set of that exercise in that week. Warm-ups are left alone.
      </p>
    </div>
  );
}
