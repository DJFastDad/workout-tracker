interface Axis {
  label: string;
  value: number;
}

const S = 340;
const C = S / 2;
const R = 108;

/** Radar over any number of axes. Values are drawn against `max`; anything above is clipped to the rim. */
export function RadarChart({ axes, max, label }: { axes: Axis[]; max: number; label: string }) {
  const n = axes.length;
  const pt = (i: number, f: number): [number, number] => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    return [C + Math.cos(a) * R * f, C + Math.sin(a) * R * f];
  };
  const poly = (f: (i: number) => number) =>
    axes
      .map((_, i) =>
        pt(i, f(i))
          .map((v) => v.toFixed(1))
          .join(','),
      )
      .join(' ');
  return (
    <svg
      viewBox={`0 0 ${S} ${S}`}
      className="radar"
      role="img"
      aria-label={`${label}. ${axes.map((a) => `${a.label} ${a.value}`).join(', ')}.`}
    >
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <polygon key={f} points={poly(() => f)} className="ring" />
      ))}
      {axes.map((_, i) => {
        const [x, y] = pt(i, 1);
        return <line key={i} x1={C} y1={C} x2={x} y2={y} className="ring" />;
      })}
      <polygon points={poly((i) => Math.min(1, axes[i].value / max))} className="shape" />
      {axes.map((a, i) => {
        const [x, y] = pt(i, 1.2);
        return (
          <text key={i} x={x} y={y + 3} textAnchor="middle" className="tick">
            {a.label}
          </text>
        );
      })}
    </svg>
  );
}
