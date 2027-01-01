
/*
============================================================================
Form Input Components
============================================================================

Purpose:
  Provides reusable, consistently styled native form controls for collecting
  and editing user input.

Components:
  - Input: Renders a single-line text input.
  - Textarea: Renders a multi-line text input.
  - Select: Renders a native dropdown selection control.

Responsibilities:
  - Applies shared form-control styling.
  - Supports custom CSS classes and native HTML attributes.
  - Forwards refs to the underlying DOM elements.
  - Provides visual feedback for disabled and invalid states.

============================================================================
*/

import * as React from "react";
import { cn } from "@/lib/utils";

// Shared styling for form controls, including borders, backgrounds,
// placeholder text, disabled states, and invalid-state indicators.
const base =
  "w-full rounded-lg border bg-card px-3 text-sm placeholder:text-muted-foreground disabled:opacity-60 disabled:cursor-not-allowed aria-[invalid=true]:border-danger";

/*
 * Renders a single-line native input element.
 * Defaults to text input type and forwards the ref and standard HTML
 * input attributes to the underlying element.
 */
export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type = "text", ...props }, ref) => (
    <input ref={ref} type={type} className={cn(base, "h-10", className)} {...props} />
  ),
);

// Sets the display name used by React DevTools.
Input.displayName = "Input";

/*
 * Renders a multi-line native textarea element.
 * Applies a minimum height and vertical padding while supporting custom
 * classes and standard HTML textarea attributes.
 */
export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => <textarea ref={ref} className={cn(base, "min-h-20 py-2", className)} {...props} />,
);

// Sets the display name used by React DevTools.
Textarea.displayName = "Textarea";

/*
 * Renders a native dropdown select element.
 * Preserves native keyboard interaction and accessibility behavior while
 * allowing custom classes and standard HTML select attributes.
 */
export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <select ref={ref} className={cn(base, "h-10 pr-8", className)} {...props}>
      {children}
    </select>
  ),
);

// Sets the display name used by React DevTools.
Select.displayName = "Select";
