
/*
============================================================================
Statistic Card Component
============================================================================

Purpose:
  Provides a reusable card for displaying key statistics and summary
  metrics across the application.

Responsibilities:
  - Displays a descriptive label and statistic value.
  - Optionally displays an accompanying icon.
  - Optionally provides supporting contextual information.
  - Maintains consistent card styling and numeric presentation.

============================================================================
*/

import { Card } from "@/components/ui/card";

/*
 * Renders a statistic inside a reusable card.
 *
 * Accepts any React-renderable value, allowing numbers, formatted text,
 * or other React elements to be displayed as the primary metric.
 */
export function StatCard({ label, value, icon, hint }: { label: string; value: React.ReactNode; icon?: React.ReactNode; hint?: string }) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between">
        {/* Displays the metric's descriptive label. */}
        <p className="text-sm text-muted-foreground">{label}</p>
        {/* Renders the optional icon alongside the label. */}
        {icon && <span className="text-primary">{icon}</span>}
      </div>
      {/* Displays the primary statistic with tabular numeric alignment. */}
      <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums">{value}</p>
      {/* Displays optional supporting information beneath the statistic. */}
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </Card>
  );
}
