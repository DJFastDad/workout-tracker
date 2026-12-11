import { useState } from 'react';

const KEY = 'lt-coach-step';
export const COACH_STEPS = [
  'Tap the check on the right of a set to log it. The weight and reps are prefilled; change them first if you need to.',
  'The rest timer counts down after each set. Use -15 and +15 to adjust it, or Skip to hide it.',
  'When you are done, tap Finish. Sets you did not complete are dropped.',
];

const read = (): number => {
  try {
    return Number(localStorage.getItem(KEY) ?? 0) || 0;
  } catch {
    return COACH_STEPS.length;
  }
};

/**
 * At most three tips, one at a time, the first time you log a workout. `ready[i]` says whether
 * tip i makes sense right now (for example the rest timer tip waits for the timer to appear).
 */
export function CoachMark({ ready }: { ready: boolean[] }) {
  const [step, setStep] = useState(read);
  if (step >= COACH_STEPS.length || !ready[step]) return null;
  const go = (n: number) => {
    try {
      localStorage.setItem(KEY, String(n));
    } catch {
      /* ignore */
    }
    setStep(n);
  };
  return (
    <div className="banner coach" role="note" data-testid="coach-mark">
      <strong>
        Tip {step + 1} of {COACH_STEPS.length}
      </strong>
      <p>{COACH_STEPS[step]}</p>
      <button className="link" onClick={() => go(step + 1)}>
        Got it
      </button>{' '}
      <button className="link" onClick={() => go(COACH_STEPS.length)}>
        Skip tips
      </button>
    </div>
  );
}
