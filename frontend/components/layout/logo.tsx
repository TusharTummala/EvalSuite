
/*
============================================================================
EvalSuite Logo Component
============================================================================

Purpose:
  Provides the reusable EvalSuite brand logo for application layouts.

Responsibilities:
  - Displays the application icon and name.
  - Supports optional custom styling through a className prop.
  - Maintains consistent icon alignment and branding presentation.

============================================================================
*/

import { ClipboardCheck } from "lucide-react";

/*
 * Renders the EvalSuite logo with an icon and application name.
 *
 * Accepts an optional className to customize the styling of the
 * outer container.
 */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-semibold tracking-tight ${className}`}>
      {/* Displays the application icon inside a branded container. */}
      <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
        <ClipboardCheck className="size-4.5" aria-hidden />
      </span>
      EvalSuite
    </span>
  );
}
