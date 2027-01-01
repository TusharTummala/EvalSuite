
"use client";

/*
============================================================================
Student Examination Result Page
============================================================================

Purpose:
  Displays the result and performance breakdown for a student's
  examination attempt.

Responsibilities:
  - Retrieve the attempt identifier from the current route.
  - Fetch the examination result from the student API.
  - Handle loading and API error states.
  - Respect the result visibility setting returned by the backend.
  - Display the score, pass status, and examination statistics.
  - Present subject-wise performance when multiple subjects exist.
  - Provide question-level answer review when results are visible.

============================================================================
*/

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, MinusCircle, XCircle } from "lucide-react";
import { StatCard } from "@/components/dashboard/stat-card";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime, formatDuration, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ResultView } from "@/types/api";

/*
 * Loads and renders the result for the examination attempt identified
 * by the dynamic attemptId route parameter.
 *
 * The backend determines whether detailed results are visible.
 * When results are unavailable for display, the page shows submission
 * confirmation and time taken instead of score and answer details.
 */
export default function ResultPage() {
  // Retrieves the attempt identifier from the dynamic route.
  const { attemptId } = useParams<{ attemptId: string }>();

  /*
   * Fetches the result associated with the current attempt.
   *
   * The query key includes attemptId so results for different attempts
   * are maintained as separate React Query entries.
   */
  const { data, error, isLoading, refetch } = useQuery({ queryKey: ["result", attemptId], queryFn: () => api<ResultView>(`/student/attempts/${attemptId}/result`) });

  // Displays the API error and allows the student to retry the request.
  if (error) return <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />;

  // Displays a loading placeholder while the result is being retrieved.
  if (isLoading || !data) return <Skeleton className="h-96" />;

  // Extracts the result summary for score and performance rendering.
  const s = data.summary;

  return (
    <>
      {/*
       * Displays the examination title, attempt number, submission time,
       * submission reason when applicable, and a link to the exam page.
       */}
      <PageHeader
        title={data.exam_title}
        description={`Attempt #${data.attempt_no} · submitted ${formatDateTime(data.submitted_at)}${data.submit_reason === "timeout" ? " (auto-submitted when time ran out)" : ""}`}
        actions={
          <Button variant="secondary" asChild>
            <Link href={`/student/exams/${data.exam_id}`}>Examination page</Link>
          </Button>
        }
      />

      {/*
       * Handles cases where detailed results are hidden or no summary
       * is available. Only submission confirmation and time taken
       * are displayed in this state.
       */}
      {!data.visible || !s ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <CheckCircle2 className="size-10 text-success" aria-hidden />
            <p className="text-lg font-semibold">Your answers have been submitted</p>
            <p className="max-w-md text-sm text-muted-foreground">{data.message}</p>
            <p className="text-xs text-muted-foreground">Time taken: {formatDuration(data.time_taken_secs)}</p>
          </CardContent>
        </Card>
      ) : (
        <>
          {/*
           * Presents the overall examination outcome.
           *
           * The visual treatment reflects the pass status, while the
           * score, total marks, percentage, and pass threshold provide
           * the numerical performance summary.
           */}
          <Card className={cn("mb-6 border-2", s.passed ? "border-success/40" : "border-danger/40")}>
            <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-5">
              <div>
                <Badge tone={s.passed ? "success" : "danger"} className="mb-2 text-sm">
                  {s.passed ? "Passed" : "Not passed"}
                </Badge>
                <p className="text-4xl font-semibold tabular-nums">
                  {formatNumber(s.score)} <span className="text-xl text-muted-foreground">/ {formatNumber(s.total_marks)}</span>
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {s.percentage}% · pass mark {s.pass_percentage}%
                </p>
              </div>
              <div className="w-full max-w-xs">
                <Progress value={s.percentage} tone={s.passed ? "success" : "danger"} label="Score" />
              </div>
            </CardContent>
          </Card>

          {/*
           * Displays the attempt's key performance indicators:
           * correct answers, incorrect answers, unanswered questions,
           * and total time taken.
           */}
          <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Correct" value={s.correct} icon={<CheckCircle2 className="size-5 text-success" />} />
            <StatCard label="Incorrect" value={s.incorrect} icon={<XCircle className="size-5 text-danger" />} />
            <StatCard label="Unanswered" value={s.unanswered} icon={<MinusCircle className="size-5 text-muted-foreground" />} />
            <StatCard label="Time taken" value={formatDuration(data.time_taken_secs)} icon={<Clock className="size-5" />} />
          </div>

          {/*
           * Displays subject-level performance only when the result
           * contains statistics for more than one subject.
           */}
          {s.subject_stats.length > 1 && (
            <Card className="mb-6">
              <CardHeader>
                <CardTitle>By subject</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {s.subject_stats.map((st) => {
                  // Calculates the total number of questions for this subject.
                  const total = st.correct + st.incorrect + st.unanswered;

                  // Calculates correct-answer percentage, using zero when there are no questions.
                  const pct = total ? (st.correct / total) * 100 : 0;

                  return (
                    <div key={st.subject_id}>
                      <div className="mb-1 flex justify-between text-sm">
                        <span>{st.subject_name}</span>
                        <span className="tabular-nums text-muted-foreground">
                          {st.correct}/{total} correct · {formatNumber(st.marks_obtained)}/{formatNumber(st.marks_total)} marks
                        </span>
                      </div>
                      <Progress value={pct} tone={pct >= 60 ? "success" : pct >= 35 ? "warning" : "danger"} label={`${st.subject_name} accuracy`} />
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}

          {/* Introduces the question-by-question examination review. */}
          <h2 className="mb-3 text-lg font-semibold">Answer review</h2>
          <ol className="space-y-4">
            {/*
             * Renders the available review entries in their supplied order.
             * Each entry includes the question, subject, outcome, awarded
             * marks, answer options, and explanation when available.
             */}
            {data.review?.map((r, i) => (
              <li key={r.question_id}>
                <Card>
                  <CardContent className="space-y-3 pt-5">
                    {/* Displays question numbering, subject, outcome, and awarded marks. */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold">Question {i + 1}</span>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-muted-foreground">{r.subject_name}</span>
                        <Badge tone={r.outcome === "correct" ? "success" : r.outcome === "incorrect" ? "danger" : "neutral"}>
                          {r.outcome === "correct" ? "Correct" : r.outcome === "incorrect" ? "Incorrect" : "Unanswered"} · {r.marks_awarded > 0 ? "+" : ""}
                          {formatNumber(r.marks_awarded)}
                        </Badge>
                      </div>
                    </div>

                    {/* Displays the question text while preserving its whitespace and line breaks. */}
                    <p className="whitespace-pre-wrap font-medium">{r.text}</p>

                    {/* Renders each answer option and identifies the selected and correct answers. */}
                    <ul className="space-y-2">
                      {r.options.map((o, oi) => {
                        // Determines whether this option is the correct answer.
                        const isCorrect = o.id === r.correct_option_id;

                        // Determines whether this option was selected by the student.
                        const isChosen = o.id === r.selected_option_id;

                        return (
                          <li
                            key={o.id}
                            className={cn("flex items-center gap-3 rounded-lg border px-3 py-2 text-sm", isCorrect && "border-success bg-success-soft", isChosen && !isCorrect && "border-danger bg-danger-soft")}
                          >
                            {/* Displays the alphabetical option identifier. */}
                            <span className="grid size-6 place-items-center rounded-full border bg-card text-xs font-medium">{String.fromCharCode(65 + oi)}</span>

                            <span className="flex-1">{o.text}</span>

                            {/* Labels the option selected by the student. */}
                            {isChosen && <span className="text-xs font-medium">Your answer</span>}

                            {/* Indicates the correct answer. */}
                            {isCorrect && <CheckCircle2 className="size-4 text-success" aria-label="Correct answer" />}

                            {/* Indicates an incorrectly selected answer. */}
                            {isChosen && !isCorrect && <XCircle className="size-4 text-danger" aria-label="Incorrect" />}
                          </li>
                        );
                      })}
                    </ul>

                    {/* Displays the explanation only when one is provided. */}
                    {r.explanation && <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">{r.explanation}</p>}
                  </CardContent>
                </Card>
              </li>
            ))}
          </ol>
        </>
      )}
    </>
  );
}
