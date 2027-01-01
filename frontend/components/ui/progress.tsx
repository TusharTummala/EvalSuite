import { cn } from "@/lib/utils";

export function Progress({ value, tone = "primary", className, label }: { value: number; tone?: "primary" | "success" | "danger" | "warning"; className?: string; label?: string }) {
  const v = Math.min(100, Math.max(0, value));
  const color = { primary: "bg-primary", success: "bg-success", danger: "bg-danger", warning: "bg-warning" }[tone];
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(v)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className={cn("h-2 w-full overflow-hidden rounded-full bg-muted", className)}
    >
      <div className={cn("h-full rounded-full transition-[width] duration-500", color)} style={{ width: `${v}%` }} />
    </div>
  );
}
