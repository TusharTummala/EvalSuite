
/*
============================================================================
Badge Component
============================================================================

Purpose:
  Provides a reusable badge component for displaying compact labels,
  statuses, and contextual information.

Responsibilities:
  - Defines consistent badge styling using class-variance-authority.
  - Supports neutral, primary, success, danger, and warning tones.
  - Uses neutral styling as the default tone.
  - Supports custom CSS classes.
  - Forwards standard HTML span attributes.

============================================================================
*/

import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

// Defines the shared badge styles and available semantic color tones.
const badgeVariants = cva("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap", {
  variants: {
    tone: {
      neutral: "bg-muted text-muted-foreground",
      primary: "bg-primary-soft text-primary",
      success: "bg-success-soft text-success",
      danger: "bg-danger-soft text-danger",
      warning: "bg-warning-soft text-warning",
    },
  },
  defaultVariants: { tone: "neutral" },
});

/*
 * Renders a compact, rounded badge using the selected semantic tone.
 * Defaults to the neutral tone and supports custom classes and standard
 * HTML span attributes.
 */
export function Badge({ className, tone, ...props }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
