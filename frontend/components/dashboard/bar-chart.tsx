
/*
============================================================================
Analytics Chart Components
============================================================================

Purpose:
  Provides lightweight chart components for displaying examination
  analytics without external charting dependencies.

Responsibilities:
  - Renders distribution data as a horizontal histogram.
  - Visualizes percentage trends over a sequence of points.
  - Displays reference lines and percentage labels.
  - Distinguishes passing and failing results using point colors.
  - Provides accessible chart labels and data descriptions.

============================================================================
*/

/*
 * Renders a CSS-based histogram using the supplied labels and values.
 * Scales each bar relative to the largest value, with a minimum scale
 * reference of 1 to handle empty or zero-valued datasets.
 */
export function Histogram({ data, label }: { data: { label: string; value: number }[]; label: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <figure aria-label={label}>
      <div className="flex h-40 items-end gap-1.5">
        {data.map((d) => (
          <div key={d.label} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${d.label}: ${d.value}`}>
            {/* Displays the numeric value above each histogram bar. */}
            <span className="text-[10px] tabular-nums text-muted-foreground">{d.value || ""}</span>
            {/* Scales the bar height proportionally to the dataset maximum. */}
            <div className="w-full rounded-t bg-primary/80" style={{ height: `${(d.value / max) * 100}%`, minHeight: d.value ? 4 : 1 }} />
          </div>
        ))}
      </div>
      {/* Displays the corresponding category labels beneath the bars. */}
      <div className="mt-1 flex gap-1.5">
        {data.map((d) => (
          <span key={d.label} className="flex-1 text-center text-[10px] text-muted-foreground">
            {d.label}
          </span>
        ))}
      </div>
    </figure>
  );
}

/*
 * Renders a percentage trend chart using native SVG elements.
 *
 * Maps each point to chart coordinates, draws reference lines at
 * 0%, 50%, and 100%, and connects the data points with a polyline.
 * Individual points use pass/fail colors and expose their values
 * through SVG title elements.
 */
export function TrendChart({ points, label }: { points: { x: string; y: number; pass: boolean }[]; label: string }) {
  // Avoids rendering an SVG chart when no trend data is available.
  if (points.length === 0) return null;

  // Defines the SVG coordinate system and its internal plotting margins.
  const w = 600;
  const h = 160;
  const pad = 24;

  // Calculates the horizontal distance between consecutive data points.
  const step = points.length > 1 ? (w - pad * 2) / (points.length - 1) : 0;

  // Converts percentage values into SVG coordinates.
  // A single point is centered horizontally within the plotting area.
  const coords = points.map((p, i) => [pad + i * step + (points.length === 1 ? (w - pad * 2) / 2 : 0), h - pad - (p.y / 100) * (h - pad * 2)] as const);

  return (
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className="w-full">
      {/* Draws horizontal reference lines and their percentage labels. */}
      {[0, 50, 100].map((g) => {
        const y = h - pad - (g / 100) * (h - pad * 2);
        return (
          <g key={g}>
            <line x1={pad} x2={w - pad} y1={y} y2={y} stroke="var(--border)" strokeDasharray="4 4" />
            <text x={0} y={y + 4} fontSize="10" fill="var(--muted-foreground)">
              {g}%
            </text>
          </g>
        );
      })}

      {/* Connects the calculated data coordinates into a continuous trend line. */}
      <polyline fill="none" stroke="var(--primary)" strokeWidth="2" points={coords.map((c) => c.join(",")).join(" ")} />

      {/* Marks each data point and provides its label and percentage as a tooltip. */}
      {coords.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="4" fill={points[i].pass ? "var(--success)" : "var(--danger)"}>
          <title>{`${points[i].x}: ${points[i].y}%`}</title>
        </circle>
      ))}
    </svg>
  );
}
