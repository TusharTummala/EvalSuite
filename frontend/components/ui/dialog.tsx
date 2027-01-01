
/*
============================================================================
Dialog Components
============================================================================

Purpose:
  Provides reusable modal dialog components using Radix UI Dialog
  primitives.

Components:
  - Dialog: Root component that manages dialog state.
  - DialogTrigger: Element that opens the dialog.
  - DialogClose: Element that closes the dialog.
  - DialogContent: Renders the modal content, overlay, heading, description,
    and close control.

Responsibilities:
  - Provides dialog state and interaction through Radix UI.
  - Renders modal content through a portal.
  - Displays an overlay behind the dialog.
  - Provides accessible dialog title and description.
  - Supports custom styling and additional dialog content.

============================================================================
*/

"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

// Exposes the Radix UI root component for managing dialog state.
export const Dialog = DialogPrimitive.Root;

// Exposes the Radix UI trigger used to open the dialog.
export const DialogTrigger = DialogPrimitive.Trigger;

// Exposes the Radix UI close primitive for dismissing the dialog.
export const DialogClose = DialogPrimitive.Close;

/*
 * Renders the dialog inside a portal with an overlay and centered content.
 * Requires a title, supports an optional description, and provides a
 * visually hidden description fallback when none is supplied.
 * Forwards additional supported Radix UI dialog content props.
 */
export function DialogContent({
  className,
  title,
  description,
  children,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & { title: string; description?: string }) {
  return (
    <DialogPrimitive.Portal>
      {/* Renders the backdrop behind the modal dialog. */}
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-slate-900/50" />
      <DialogPrimitive.Content
        className={cn(
          "fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border bg-card p-6 shadow-xl",
          className,
        )}
        {...props}
      >
        {/* Provides the accessible dialog heading and description. */}
        <div className="mb-4 space-y-1 pr-6">
          <DialogPrimitive.Title className="text-lg font-semibold">{title}</DialogPrimitive.Title>
          {description ? (
            <DialogPrimitive.Description className="text-sm text-muted-foreground">{description}</DialogPrimitive.Description>
          ) : (
            <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
          )}
        </div>

        {/* Renders the content supplied by the dialog consumer. */}
        {children}

        {/* Provides an accessible control for closing the dialog. */}
        <DialogPrimitive.Close className="absolute right-4 top-4 rounded-md p-1 text-muted-foreground hover:bg-muted" aria-label="Close">
          <X className="size-4" />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
