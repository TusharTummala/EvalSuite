import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatNumber, titleCase } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Difficulty, QuestionOption } from "@/types/api";

const tone = { easy: "success", medium: "warning", hard: "danger" } as const;

export function DifficultyBadge({ value }: { value: Difficulty }) {
  return <Badge tone={tone[value]}>{titleCase(value)}</Badge>;
}

/** Renders a question the way a student sees it; optionally reveals the answer key. */
export function QuestionPreview({
  text,
  options,
  correctId,
  marks,
  negativeMarks,
  explanation,
  showAnswer = true,
}: {
  text: string;
  options: QuestionOption[];
  correctId?: string;
  marks?: number;
  negativeMarks?: number;
  explanation?: string;
  showAnswer?: boolean;
}) {
  return (
    <div className="space-y-3">
      <p className="whitespace-pre-wrap font-medium">{text || <span className="text-muted-foreground">Your question appears here…</span>}</p>
      <ul className="space-y-2">
        {options.map((o, i) => {
          const correct = showAnswer && o.id === correctId;
          return (
            <li key={o.id} className={cn("flex items-center gap-3 rounded-lg border px-3 py-2 text-sm", correct && "border-success bg-success-soft")}>
              <span className="grid size-6 place-items-center rounded-full border bg-card text-xs font-medium">{String.fromCharCode(65 + i)}</span>
              <span className="flex-1">{o.text || <span className="text-muted-foreground">Option {i + 1}</span>}</span>
              {correct && <Check className="size-4 text-success" aria-label="Correct answer" />}
            </li>
          );
        })}
      </ul>
      {(marks !== undefined || negativeMarks) && (
        <p className="text-xs text-muted-foreground">
          {marks !== undefined && <>+{formatNumber(marks)} mark(s)</>}
          {negativeMarks ? <> · −{formatNumber(negativeMarks)} for a wrong answer</> : null}
        </p>
      )}
      {showAnswer && explanation && <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">{explanation}</p>}
    </div>
  );
}
