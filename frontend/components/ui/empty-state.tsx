
/*
============================================================================
Empty and Error State Components
============================================================================

Purpose:
  Provides reusable UI components for communicating empty content and
  error conditions throughout the application.

Components:
  - EmptyState: Displays a placeholder when no content is available.
  - ErrorState: Displays an error message with an optional retry action.

Responsibilities:
  - Provides consistent layouts for empty and error states.
  - Supports optional icons and supporting content.
  - Exposes error messages through accessible alert semantics.
  - Allows users to trigger a retry callback when available.

============================================================================
*/

import * as React from "react";

/*
 * Renders a centered placeholder for sections with no available content.
 * Supports an optional icon and additional content alongside the required
 * title.
 */
export function EmptyState({ icon, title, children }: { icon?: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed bg-card px-6 py-12 text-center">
      {icon && <div className="text-muted-foreground">{icon}</div>}
      <p className="font-medium">{title}</p>
      {children && <div className="max-w-sm text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}

/*
 * Renders an error message using accessible alert semantics.
 * Displays a Retry button only when an onRetry callback is provided and
 * invokes that callback when the button is clicked.
 */
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
      {message}
      {onRetry && (
        <button onClick={onRetry} className="ml-3 font-medium underline cursor-pointer">
          Retry
        </button>
      )}
    </div>
  );
}
