
/*
============================================================================
Examination Phase Badge
============================================================================

Purpose:
  Displays an examination's current lifecycle phase using a
  consistently styled badge.

Responsibilities:
  - Map examination phases to display labels.
  - Associate each phase with its corresponding badge tone.
  - Render the phase label using the shared Badge component.

============================================================================
*/

import { Badge } from "@/components/ui/badge";
import type { Phase } from "@/types/api";

/*
 * Defines the display label and visual tone for each supported
 * examination lifecycle phase.
 *
 * Record ensures that every Phase has a corresponding configuration.
 */
const map: Record<Phase, { label: string; tone: "neutral" | "primary" | "success" | "danger" | "warning" }> = {
  draft: { label: "Draft", tone: "neutral" },
  upcoming: { label: "Scheduled", tone: "primary" },
  open: { label: "Open", tone: "success" },
  closed: { label: "Closed", tone: "warning" },
  archived: { label: "Archived", tone: "neutral" },
};

/*
 * Renders a badge representing the supplied examination phase.
 *
 * Looks up the phase configuration and passes its label and tone
 * to the shared Badge component.
 */
export function PhaseBadge({ phase }: { phase: Phase }) {
  const m = map[phase];
  return <Badge tone={m.tone}>{m.label}</Badge>;
}
