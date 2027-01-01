/** Dependency-free accessible horizontal/vertical charts (SVG-free, CSS only). */

export function Histogram({ data, label }: { data: { label: string; value: number }[]; label: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <figure aria-label={label}>
      <div className="flex h-40 items-end gap-1.5">
        {data.map((d) => (
          <div key={d.label} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${d.label}: ${d.value}`}>
            <span className="text-[10px] tabular-nums text-muted-foreground">{d.value || ""}</span>
            <div className="w-full rounded-t bg-primary/80" style={{ height: `${(d.value / max) * 100}%`, minHeight: d.value ? 4 : 1 }} />
          </div>
        ))}
      </div>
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

export function TrendChart({ points, label }: { points: { x: string; y: number; pass: boolean }[]; label: string }) {
  if (points.length === 0) return null;
  const w = 600;
  const h = 160;
  const pad = 24;
  const step = points.length > 1 ? (w - pad * 2) / (points.length - 1) : 0;
  const coords = points.map((p, i) => [pad + i * step + (points.length === 1 ? (w - pad * 2) / 2 : 0), h - pad - (p.y / 100) * (h - pad * 2)] as const);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className="w-full">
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
      <polyline fill="none" stroke="var(--primary)" strokeWidth="2" points={coords.map((c) => c.join(",")).join(" ")} />
      {coords.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="4" fill={points[i].pass ? "var(--success)" : "var(--danger)"}>
          <title>{`${points[i].x}: ${points[i].y}%`}</title>
        </circle>
      ))}
    </svg>
  );
}
