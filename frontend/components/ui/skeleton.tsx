
/*
============================================================================
Loading Skeleton Components
============================================================================

Purpose:
  Provides reusable placeholder components for representing content while
  application data is loading.

Components:
  - Skeleton: Renders an animated placeholder element.
  - ListSkeleton: Renders a configurable list of placeholder rows.

Responsibilities:
  - Provides consistent loading-state styling.
  - Supports optional custom styling.
  - Exposes loading status information for assistive technologies.

============================================================================
*/

import { cn } from "@/lib/utils";

/*
 * Renders an animated placeholder with a muted background and rounded
 * corners.
 * Accepts an optional class name for customizing its appearance.
 * Marks the placeholder as hidden from assistive technologies.
 */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-muted", className)} aria-hidden />;
}

/*
 * Renders a loading indicator containing the requested number of skeleton
 * rows.
 * Defaults to five rows when no row count is provided.
 */
export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2" role="status" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-12 w-full" />
      ))}
    </div>
  );
}
