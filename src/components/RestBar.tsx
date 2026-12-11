import { useEffect, useState } from 'react';
import { restTimer } from '../config';
import { useRest, beep } from '../features/rest';
import { useApp } from '../features/store';
import { remainingSec } from '../domain/rest';
import { clock } from '../domain/format';

/** Countdown strip pinned to the bottom of the workout screen. */
export function RestBar() {
  const endsAt = useRest((s) => s.endsAt);
  const totalSec = useRest((s) => s.totalSec);
  const adjust = useRest((s) => s.adjust);
  const stop = useRest((s) => s.stop);
  const settings = useApp((s) => s.settings);
  const [now, setNow] = useState(() => Date.now());
  const [finishedAt, setFinishedAt] = useState<number | null>(null);

  useEffect(() => {
    if (endsAt === null) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [endsAt]);

  const left = endsAt === null ? 0 : remainingSec(endsAt, now);
  const done = endsAt !== null && left === 0;
  useEffect(() => {
    if (!done || finishedAt === endsAt) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFinishedAt(endsAt);
    if (settings?.restSound) beep();
    if (settings?.restVibrate) navigator.vibrate?.([200, 100, 200]);
    const t = setTimeout(stop, 4000);
    return () => clearTimeout(t);
  }, [done, endsAt, finishedAt, settings, stop]);

  if (endsAt === null) return null;
  const pct = totalSec > 0 ? Math.min(100, ((totalSec - left) / totalSec) * 100) : 100;
  return (
    <div className="restbar" role="timer" aria-label="Rest timer" data-testid="rest-bar">
      <div className="restbar-fill" style={{ width: `${pct}%` }} />
      <button
        onClick={() => adjust(-restTimer.adjustSec)}
        aria-label={`Subtract ${restTimer.adjustSec} seconds`}
      >
        -{restTimer.adjustSec}
      </button>
      <strong className="restbar-time" aria-live="off">
        {done ? 'Go!' : clock(left)}
      </strong>
      <button
        onClick={() => adjust(restTimer.adjustSec)}
        aria-label={`Add ${restTimer.adjustSec} seconds`}
      >
        +{restTimer.adjustSec}
      </button>
      <button onClick={stop}>Skip</button>
    </div>
  );
}
