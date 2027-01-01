import { Badge } from "@/components/ui/badge";
import type { Phase } from "@/types/api";

const map: Record<Phase, { label: string; tone: "neutral" | "primary" | "success" | "danger" | "warning" }> = {
  draft: { label: "Draft", tone: "neutral" },
  upcoming: { label: "Scheduled", tone: "primary" },
  open: { label: "Open", tone: "success" },
  closed: { label: "Closed", tone: "warning" },
  archived: { label: "Archived", tone: "neutral" },
};

export function PhaseBadge({ phase }: { phase: Phase }) {
  const m = map[phase];
  return <Badge tone={m.tone}>{m.label}</Badge>;
}
