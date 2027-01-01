
/*
============================================================================
Question Preview Components
============================================================================

Purpose:
  Provides reusable components for displaying question difficulty and
  previewing questions with their available answer options.

Responsibilities:
  - Maps difficulty levels to semantic badge tones.
  - Renders question text and answer options.
  - Optionally identifies the correct answer.
  - Displays positive and negative marking information.
  - Optionally displays the question explanation.

============================================================================
*/

import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatNumber, titleCase } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Difficulty, QuestionOption } from "@/types/api";

// Maps each difficulty level to its corresponding badge tone.
const tone = { easy: "success", medium: "warning", hard: "danger" } as const;

/*
 * Displays the difficulty level using a semantic badge tone and
 * a human-readable title-case label.
 */
export function DifficultyBadge({ value }: { value: Difficulty }) {
  return <Badge tone={tone[value]}>{titleCase(value)}</Badge>;
}

/*
 * Renders a question preview in a student-facing format.
 *
 * When showAnswer is enabled, highlights the option matching correctId
 * and displays the explanation when one is provided.
 *
 * Also displays marking information when marks or negativeMarks are set.
 */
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
          // Identifies the correct option only when answer visibility is enabled.
          const correct = showAnswer && o.id === correctId;
          return (
            <li key={o.id} className={cn("flex items-center gap-3 rounded-lg border px-3 py-2 text-sm", correct && "border-success bg-success-soft")}>
              {/* Displays the option's alphabetical position. */}
              <span className="grid size-6 place-items-center rounded-full border bg-card text-xs font-medium">{String.fromCharCode(65 + i)}</span>
              {/* Displays a positional placeholder when the option text is empty. */}
              <span className="flex-1">{o.text || <span className="text-muted-foreground">Option {i + 1}</span>}</span>
              {/* Displays a check icon beside the identified correct option. */}
              {correct && <Check className="size-4 text-success" aria-label="Correct answer" />}
            </li>
          );
        })}
      </ul>
      {/* Displays positive marks and, when truthy, the negative marking value. */}
      {(marks !== undefined || negativeMarks) && (
        <p className="text-xs text-muted-foreground">
          {marks !== undefined && <>+{formatNumber(marks)} mark(s)</>}
          {negativeMarks ? <> · −{formatNumber(negativeMarks)} for a wrong answer</> : null}
        </p>
      )}
      {/* Displays the explanation only when answer visibility is enabled. */}
      {showAnswer && explanation && <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">{explanation}</p>}
    </div>
  );
}
