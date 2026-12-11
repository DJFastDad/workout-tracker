import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sheet } from '../components/Sheet';
import { WeightInput } from '../components/WeightInput';
import { startProgram, trainingMaxNeeds, type TrainingMaxNeed } from '../data/programs';
import { db } from '../data/db';
import { nowIso } from '../data/ids';
import { displayWeight } from '../domain/units';
import { useApp, useUnit } from './store';

export function StartSheet({
  programId,
  title,
  onClose,
}: {
  programId: string;
  title: string;
  onClose: () => void;
}) {
  const unit = useUnit();
  const toast = useApp((s) => s.showToast);
  const navigate = useNavigate();
  const [needs, setNeeds] = useState<TrainingMaxNeed[] | null>(null);
  const [maxes, setMaxes] = useState<Record<string, number | null>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    trainingMaxNeeds(programId).then((n) => {
      setNeeds(n);
      setMaxes(Object.fromEntries(n.map((x) => [x.exercise.id, x.suggestedKg])));
    });
  }, [programId]);

  if (!needs) return null;
  const complete = needs.every((n) => (maxes[n.exercise.id] ?? 0) > 0);

  const start = async () => {
    setBusy(true);
    const tm = Object.fromEntries(
      needs.map((n) => [n.exercise.id, maxes[n.exercise.id] as number]),
    );
    // Starting a program that is already active replaces the old run.
    const active = await db.userPrograms
      .where('programId')
      .equals(programId)
      .filter((u) => u.status === 'active')
      .toArray();
    for (const a of active)
      await db.userPrograms.update(a.id, { status: 'paused', updatedAt: nowIso() });
    await startProgram(programId, tm);
    toast(`${title} started`);
    onClose();
    navigate('/');
  };

  return (
    <Sheet
      title="Start program"
      onClose={onClose}
      footer={
        <button className="primary" disabled={!complete || busy} onClick={start}>
          Start {title}
        </button>
      }
    >
      {needs.length === 0 ? (
        <p>This program has no percent-based sets, so there is nothing to set up.</p>
      ) : (
        <>
          <p>
            Heavy sets in this program are a percent of your training max. Enter a weight you could
            lift for a good set of 3 to 5 reps, or about 90% of your best one-rep max.
          </p>
          {needs.map((n) => (
            <div className="row" key={n.exercise.id}>
              <label htmlFor={`tm-${n.exercise.id}`}>
                {n.exercise.name}
                {n.suggestedKg !== null && (
                  <span className="muted">
                    {' '}
                    (from your records: {displayWeight(n.suggestedKg, unit)} {unit})
                  </span>
                )}
              </label>
              <WeightInput
                id={`tm-${n.exercise.id}`}
                label={`${n.exercise.name} training max`}
                unit={unit}
                valueKg={maxes[n.exercise.id] ?? null}
                onChangeKg={(kg) => setMaxes({ ...maxes, [n.exercise.id]: kg })}
              />
            </div>
          ))}
          {!complete && <p className="muted">Fill in every training max to continue.</p>}
        </>
      )}
    </Sheet>
  );
}
