
/*
============================================================================
Label Component
============================================================================

Purpose:
  Provides a reusable, accessible form label using the Radix UI Label
  primitive.

Responsibilities:
  - Inherits accessibility behavior from the Radix UI Label primitive.
  - Supports forwarded React refs.
  - Accepts standard Radix label properties.
  - Applies consistent typography and optional custom styling.

============================================================================
*/

"use client";

import * as React from "react";
import * as LabelPrimitive from "@radix-ui/react-label";
import { cn } from "@/lib/utils";

/*
 * Renders a styled label using the Radix UI Label primitive.
 * Forwards the ref to the underlying primitive and merges custom classes
 * with the default label styling.
 */
export const Label = React.forwardRef<
  React.ComponentRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root>
>(({ className, ...props }, ref) => (
  <LabelPrimitive.Root ref={ref} className={cn("text-sm font-medium leading-none", className)} {...props} />
));

// Sets the display name used by React DevTools.
Label.displayName = "Label";
