
/*
============================================================================
Form Field Component
============================================================================

Purpose:
  Provides a reusable form field layout that combines a label, input
  control, and optional hint or validation error message.

Responsibilities:
  - Associates the label with its corresponding form control.
  - Renders the supplied form control as a child element.
  - Displays contextual hint text when no error is present.
  - Displays validation errors with accessible alert semantics.
  - Supports custom CSS classes for layout customization.

============================================================================
*/

import * as React from "react";
import { Label } from "./label";
import { cn } from "@/lib/utils";

/*
 * Renders a labeled form field with its control and optional supporting text.
 * Displays the hint only when no error is provided. When an error exists,
 * renders it with role="alert" for assistive technology announcements.
 */
export function Field({
  label,
  htmlFor,
  error,
  hint,
  className,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
