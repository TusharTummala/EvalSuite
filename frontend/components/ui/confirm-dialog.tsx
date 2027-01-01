
/*
============================================================================
Confirmation Dialog Component
============================================================================

Purpose:
  Provides a reusable confirmation modal for destructive or irreversible
  user actions.

Responsibilities:
  - Displays a configurable confirmation title and description.
  - Supports custom confirmation button labels and visual tones.
  - Provides cancellation through the Cancel button.
  - Handles synchronous and asynchronous confirmation callbacks.
  - Displays a loading state while confirmation is in progress.
  - Closes the dialog after successful confirmation.

============================================================================
*/

"use client";

import { useState } from "react";
import { Button } from "./button";
import { Dialog, DialogContent } from "./dialog";

/*
 * Renders a controlled confirmation dialog for user actions.
 * Executes the supplied confirmation callback, keeps the dialog open if
 * the callback rejects, and closes it after successful completion.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirm",
  tone = "danger",
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  tone?: "danger" | "default";
  onConfirm: () => Promise<unknown> | unknown;
}) {
  // Tracks whether the confirmation callback is currently executing.
  const [busy, setBusy] = useState(false);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title} description={description}>
        <div className="flex justify-end gap-2 pt-2">
          {/* Closes the dialog without executing the confirmation callback. */}
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant={tone === "danger" ? "danger" : "default"}
            loading={busy}
            onClick={async () => {
              // Activates the loading state before executing the callback.
              setBusy(true);
              try {
                // Waits for synchronous or asynchronous confirmation to complete.
                await onConfirm();

                // Closes the dialog only when the callback completes successfully.
                onOpenChange(false);
              } finally {
                // Resets the loading state whether confirmation succeeds or fails.
                setBusy(false);
              }
            }}
          >
            {confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
