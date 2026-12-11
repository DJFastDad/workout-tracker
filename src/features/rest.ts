import { create } from 'zustand';
import { restTimer } from '../config';
import { adjustEnd } from '../domain/rest';

const KEY = 'lt-rest';

interface RestState {
  endsAt: number | null;
  totalSec: number;
  start: (sec: number) => void;
  adjust: (deltaSec: number) => void;
  stop: () => void;
}

function load(): { endsAt: number | null; totalSec: number } {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { endsAt: null, totalSec: 0 };
    const v = JSON.parse(raw) as { endsAt: number; totalSec: number };
    // A timer that ended long ago is not worth resuming.
    return v.endsAt > Date.now() - 5000 ? v : { endsAt: null, totalSec: 0 };
  } catch {
    return { endsAt: null, totalSec: 0 };
  }
}

const save = (endsAt: number | null, totalSec: number) => {
  try {
    if (endsAt === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify({ endsAt, totalSec }));
  } catch {
    /* private mode: the timer still works for this session */
  }
};

export const useRest = create<RestState>((set, get) => ({
  ...load(),
  start: (sec) => {
    const endsAt = Date.now() + sec * 1000;
    save(endsAt, sec);
    set({ endsAt, totalSec: sec });
  },
  adjust: (deltaSec) => {
    const { endsAt, totalSec } = get();
    if (endsAt === null) return;
    const next = adjustEnd(endsAt, deltaSec, Date.now());
    save(next, totalSec);
    set({ endsAt: next });
  },
  stop: () => {
    save(null, 0);
    set({ endsAt: null, totalSec: 0 });
  },
}));

let ctx: AudioContext | null = null;

/** Short beeps. Browsers only allow audio after a tap, which logging a set always is. */
export function beep(): void {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    for (let i = 0; i < restTimer.beeps; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = restTimer.beepHz;
      gain.gain.value = 0.2;
      osc.connect(gain).connect(ctx.destination);
      const t = ctx.currentTime + (i * restTimer.beepMs * 2) / 1000;
      osc.start(t);
      osc.stop(t + restTimer.beepMs / 1000);
    }
  } catch {
    /* no audio available */
  }
}

/** Primes audio inside a tap so the end-of-rest beep is allowed to play later. */
export function unlockAudio(): void {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    /* ignore */
  }
}
