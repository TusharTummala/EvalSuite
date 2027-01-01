
/*
============================================================================
Student Examination Card
============================================================================

Purpose:
  Displays an examination summary in the student examination interface.

Responsibilities:
  - Display examination title, subjects, and description.
  - Show the current examination phase.
  - Present duration, question count, marks, and attempt information.
  - Display the examination availability window.
  - Show the student's best percentage when available.
  - Provide context-aware navigation to start, resume, or view an exam.

============================================================================
*/

import Link from "next/link";
import { CalendarClock, Clock, ListChecks, Repeat } from "lucide-react";
import { PhaseBadge } from "./phase-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatDateTime, formatNumber } from "@/lib/format";
import type { StudentExamItem } from "@/types/api";

/*
 * Renders an examination card using the student-facing exam data.
 *
 * The navigation action depends on whether the student has an active
 * attempt and whether the examination can currently be started.
 */
export function ExamCard({ exam }: { exam: StudentExamItem }) {
  // Determines whether the student has an active attempt to resume.
  const resume = !!exam.active_attempt_id;

  return (
    <Card className="flex flex-col gap-3 p-5">
      {/* Displays the examination title, subjects, and current phase. */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold leading-snug">{exam.title}</h3>

          {/* Displays associated subjects when at least one is available. */}
          {exam.subjects.length > 0 && <p className="mt-0.5 text-xs text-muted-foreground">{exam.subjects.join(" · ")}</p>}
        </div>
        <PhaseBadge phase={exam.phase} />
      </div>

      {/* Displays an optional examination description with line truncation. */}
      {exam.description && <p className="line-clamp-2 text-sm text-muted-foreground">{exam.description}</p>}

      {/* Presents examination details in a compact definition list. */}
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
        {/* Displays the examination duration. */}
        <div className="flex items-center gap-1.5">
          <Clock className="size-3.5" aria-hidden />
          <dt className="sr-only">Duration</dt>
          <dd>{exam.duration_minutes} min</dd>
        </div>

        {/* Displays the number of questions and total available marks. */}
        <div className="flex items-center gap-1.5">
          <ListChecks className="size-3.5" aria-hidden />
          <dt className="sr-only">Questions</dt>
          <dd>
            {exam.question_count} Q · {formatNumber(exam.total_marks)} marks
          </dd>
        </div>

        {/* Displays the number of attempts already used and the maximum allowed. */}
        <div className="flex items-center gap-1.5">
          <Repeat className="size-3.5" aria-hidden />
          <dt className="sr-only">Attempts</dt>
          <dd>
            {exam.attempts_used}/{exam.max_attempts} attempts
          </dd>
        </div>

        {/* Displays the formatted examination start and end timestamps. */}
        <div className="col-span-2 flex items-center gap-1.5">
          <CalendarClock className="size-3.5" aria-hidden />
          <dt className="sr-only">Window</dt>
          <dd>
            {formatDateTime(exam.start_at)} → {formatDateTime(exam.end_at)}
          </dd>
        </div>
      </dl>

      {/* Displays the best result, when available, and the examination action. */}
      <div className="mt-auto flex items-center justify-between pt-1">
        {exam.best_percentage !== null ? <span className="text-sm">Best: <strong>{exam.best_percentage}%</strong></span> : <span />}
        <Button asChild variant={exam.can_start ? "default" : "secondary"} size="sm">
          {/* Routes the student to the examination details or active attempt page. */}
          <Link href={`/student/exams/${exam.id}`}>{resume ? "Resume" : exam.can_start ? "Start" : "View"}</Link>
        </Button>
      </div>
    </Card>
  );
}
