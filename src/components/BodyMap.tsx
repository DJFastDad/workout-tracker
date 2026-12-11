import { bandStatus } from '../domain/muscles';
import { MUSCLE_LABELS } from '../config/vocab';

interface Region {
  muscle: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

// Schematic silhouettes, not anatomy: each rectangle is one muscle group's area.
const FRONT: Region[] = [
  { muscle: 'front_delts', x: 58, y: 56, w: 16, h: 20 },
  { muscle: 'front_delts', x: 126, y: 56, w: 16, h: 20 },
  { muscle: 'side_delts', x: 42, y: 62, w: 14, h: 18 },
  { muscle: 'side_delts', x: 144, y: 62, w: 14, h: 18 },
  { muscle: 'chest', x: 76, y: 58, w: 24, h: 26 },
  { muscle: 'chest', x: 100, y: 58, w: 24, h: 26 },
  { muscle: 'biceps', x: 40, y: 84, w: 14, h: 32 },
  { muscle: 'biceps', x: 146, y: 84, w: 14, h: 32 },
  { muscle: 'forearms', x: 36, y: 118, w: 14, h: 40 },
  { muscle: 'forearms', x: 150, y: 118, w: 14, h: 40 },
  { muscle: 'abs', x: 88, y: 88, w: 24, h: 46 },
  { muscle: 'obliques', x: 74, y: 90, w: 14, h: 42 },
  { muscle: 'obliques', x: 112, y: 90, w: 14, h: 42 },
  { muscle: 'quads', x: 72, y: 140, w: 26, h: 62 },
  { muscle: 'quads', x: 102, y: 140, w: 26, h: 62 },
  { muscle: 'adductors', x: 94, y: 142, w: 12, h: 44 },
  { muscle: 'calves', x: 78, y: 208, w: 18, h: 44 },
  { muscle: 'calves', x: 104, y: 208, w: 18, h: 44 },
];

const BACK: Region[] = [
  { muscle: 'traps', x: 82, y: 46, w: 36, h: 18 },
  { muscle: 'rear_delts', x: 58, y: 58, w: 18, h: 20 },
  { muscle: 'rear_delts', x: 124, y: 58, w: 18, h: 20 },
  { muscle: 'upper_back', x: 78, y: 66, w: 44, h: 24 },
  { muscle: 'lats', x: 72, y: 92, w: 16, h: 30 },
  { muscle: 'lats', x: 112, y: 92, w: 16, h: 30 },
  { muscle: 'lower_back', x: 90, y: 94, w: 20, h: 36 },
  { muscle: 'triceps', x: 40, y: 80, w: 16, h: 36 },
  { muscle: 'triceps', x: 144, y: 80, w: 16, h: 36 },
  { muscle: 'forearms', x: 36, y: 118, w: 14, h: 40 },
  { muscle: 'forearms', x: 150, y: 118, w: 14, h: 40 },
  { muscle: 'glutes', x: 76, y: 136, w: 24, h: 26 },
  { muscle: 'glutes', x: 100, y: 136, w: 24, h: 26 },
  { muscle: 'hamstrings', x: 72, y: 166, w: 26, h: 42 },
  { muscle: 'hamstrings', x: 102, y: 166, w: 26, h: 42 },
  { muscle: 'calves', x: 78, y: 212, w: 18, h: 42 },
  { muscle: 'calves', x: 104, y: 212, w: 18, h: 42 },
];

/** Front and back figures, each region tinted by weekly sets against the target band and labelled with the number. */
export function BodyMap({ sets }: { sets: Record<string, number> }) {
  const figure = (regions: Region[], dx: number, name: string) => (
    <g transform={`translate(${dx} 0)`} role="group" aria-label={name}>
      <circle cx="100" cy="28" r="16" className="body-head" />
      {regions.map((r, i) => {
        const n = sets[r.muscle] ?? 0;
        const status = n === 0 ? 'none' : bandStatus(n);
        return (
          <g key={i} className={`region r-${status}`}>
            <title>{`${MUSCLE_LABELS[r.muscle] ?? r.muscle}: ${n} sets`}</title>
            <rect x={r.x} y={r.y} width={r.w} height={r.h} rx="6" />
            {n > 0 && r.w >= 14 && (
              <text x={r.x + r.w / 2} y={r.y + r.h / 2 + 3} textAnchor="middle">
                {n}
              </text>
            )}
          </g>
        );
      })}
      <text x="100" y="268" textAnchor="middle" className="body-label">
        {name}
      </text>
    </g>
  );
  return (
    <svg
      viewBox="28 0 344 276"
      className="bodymap"
      role="img"
      aria-label="Sets per muscle this period, front and back. The numbers are listed in the table view."
    >
      {figure(FRONT, 0, 'Front')}
      {figure(BACK, 200, 'Back')}
    </svg>
  );
}
