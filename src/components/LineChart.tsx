export interface ChartPoint {
  /** Timestamp in ms. */
  x: number;
  y: number;
}

interface Props {
  points: ChartPoint[];
  /** Second series drawn as a thinner line, for example a moving average. */
  overlay?: ChartPoint[];
  format: (y: number) => string;
  label: string;
}

const W = 320;
const H = 150;
const PAD = { l: 8, r: 8, t: 14, b: 22 };

const dateText = (ms: number) =>
  new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' });

/** Small dependency-free line chart. The label is read aloud, so it states the range and the latest value. */
export function LineChart({ points, overlay, format, label }: Props) {
  if (points.length === 0) return <p className="muted">No data yet.</p>;
  const all = [...points, ...(overlay ?? [])];
  const xs = all.map((p) => p.x);
  const ys = all.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  let minY = Math.min(...ys);
  let maxY = Math.max(...ys);
  if (minY === maxY) {
    minY -= 1;
    maxY += 1;
  }
  const sx = (x: number) =>
    maxX === minX ? W / 2 : PAD.l + ((x - minX) / (maxX - minX)) * (W - PAD.l - PAD.r);
  const sy = (y: number) => PAD.t + (1 - (y - minY) / (maxY - minY)) * (H - PAD.t - PAD.b);
  const line = (list: ChartPoint[]) =>
    list.map((p) => `${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
  const last = points[points.length - 1];
  return (
    <figure className="chart">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${label}. ${points.length} points, from ${format(Math.min(...points.map((p) => p.y)))} to ${format(Math.max(...points.map((p) => p.y)))}, latest ${format(last.y)}.`}
      >
        <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} className="axis" />
        <text x={PAD.l} y={PAD.t - 3} className="tick">
          {format(maxY)}
        </text>
        <text x={PAD.l} y={H - PAD.b - 3} className="tick">
          {format(minY)}
        </text>
        <text x={PAD.l} y={H - 6} className="tick">
          {dateText(minX)}
        </text>
        <text x={W - PAD.r} y={H - 6} className="tick" textAnchor="end">
          {dateText(maxX)}
        </text>
        {points.length > 1 && (
          <polyline points={line(points)} className={overlay ? 'raw' : 'main'} fill="none" />
        )}
        {overlay && overlay.length > 1 && (
          <polyline points={line(overlay)} className="main" fill="none" />
        )}
        {points.map((p, i) => (
          <circle key={i} cx={sx(p.x)} cy={sy(p.y)} r={overlay ? 2.5 : 3.5} className="dot" />
        ))}
      </svg>
    </figure>
  );
}
