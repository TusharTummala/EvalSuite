
/*
============================================================================
Progress Component
============================================================================

Purpose:
  Provides a reusable visual progress indicator for displaying completion
  or advancement as a percentage.

Responsibilities:
  - Clamps progress values to the range of 0–100.
  - Supports primary, success, danger, and warning color tones.
  - Applies a smooth width transition when the progress changes.
  - Exposes progress information through ARIA attributes.

============================================================================
*/

import { cn } from "@/lib/utils";

/*
 * Renders an accessible horizontal progress bar.
 * Clamps the supplied value between 0 and 100, applies the selected color
 * tone, and optionally accepts a custom class name and accessible label.
 */
export function Progress({ value, tone = "primary", className, label }: { value: number; tone?: "primary" | "success" | "danger" | "warning"; className?: string; label?: string }) {
  // Restricts the progress value to the supported percentage range.
  const v = Math.min(100, Math.max(0, value));

  // Maps each supported tone to its corresponding background color class.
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
