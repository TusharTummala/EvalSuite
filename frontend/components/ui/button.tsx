
/*
============================================================================
Button Component
============================================================================

Purpose:
  Provides a reusable button component with configurable visual variants,
  sizes, and loading states.

Responsibilities:
  - Defines consistent button styles using class-variance-authority.
  - Supports default, secondary, ghost, danger, success, and link variants.
  - Provides default, small, large, and icon sizes.
  - Supports rendering child components through Radix UI Slot.
  - Displays a loading indicator and disables interaction while loading.
  - Forwards refs and standard HTML button attributes.

============================================================================
*/

import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

// Defines the available visual variants and sizes for the button component.
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm",
        secondary: "bg-card text-foreground border hover:bg-muted",
        ghost: "hover:bg-muted text-foreground",
        danger: "bg-danger text-white hover:bg-danger/90 shadow-sm",
        success: "bg-success text-white hover:bg-success/90 shadow-sm",
        link: "text-primary underline-offset-4 hover:underline px-0",
      },
      size: { default: "h-10 px-4", sm: "h-8 px-3 text-xs", lg: "h-11 px-6", icon: "h-9 w-9" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

// Extends native button attributes with supported styling and loading options.
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

/*
 * Renders a configurable button with support for custom variants, sizes,
 * and loading states.
 * Uses Radix Slot when asChild is enabled to apply button properties and
 * styling to the supplied child element.
 * Forwards the ref to the rendered component.
 */
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild, loading, children, disabled, ...props }, ref) => {
    // Selects either the Radix Slot or a native button as the rendered element.
    const Comp = asChild ? Slot : "button";

    return (
      <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} disabled={disabled || loading} {...props}>
        {asChild ? (
          // Renders the supplied child directly when using the Radix Slot.
          children
        ) : (
          <>
            {/* Displays a loading indicator before the button content when loading. */}
            {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {children}
          </>
        )}
      </Comp>
    );
  },
);

// Sets the display name used by React DevTools.
Button.displayName = "Button";
