
"use client";

/*
============================================================================
Student Examination Detail Page
============================================================================

Purpose:
  Displays detailed information about an examination and provides
  the student with the controls needed to start or resume an attempt.

Responsibilities:
  - Retrieve examination details and student-specific attempt information.
  - Display examination instructions and assessment rules.
  - Explain duration, attempt limits, pass requirements, and result visibility.
  - Retrieve and display leaderboard information when available.
  - Display examination scheduling and scoring details.
  - Allow students to start a new attempt or resume an active attempt.
  - Display the student's previous attempts and their available results.
  - Require confirmation before starting a new examination attempt.

============================================================================
*/

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Trophy } from "lucide-react";
import { toast } from "sonner";
import { PhaseBadge } from "@/components/examination/phase-badge";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ErrorState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, Td, Th } from "@/components/ui/table";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime, formatDuration, formatNumber } from "@/lib/format";
import type { LeaderRow, StudentExamItem } from "@/types/api";

/*
 * Defines the examination detail response returned by the student API.
 *
 * Includes the examination information, instructions, assessment settings,
 * result visibility policy, and the student's existing attempts.
 */
interface Detail {
  exam: StudentExamItem;
  instructions: string;
  negative_marking: boolean;
  result_visibility: "immediate" | "after_end" | "manual";
  attempts: { id: string; attempt_no: number; status: "in_progress" | "submitted"; started_at: number; submitted_at: number | null }[];
}

/*
 * Retrieves and renders the details of a selected examination.
 *
 * Also manages leaderboard retrieval, attempt navigation, and the
 * confirmation flow for starting a new examination attempt.
 */
export default function StudentExamDetail() {
  // Retrieves the examination identifier from the dynamic route.
  const { id } = useParams<{ id: string }>();

  // Provides client-side navigation after a new attempt is created.
  const router = useRouter();

  // Controls the visibility of the examination start confirmation dialog.
  const [confirm, setConfirm] = useState(false);

  /*
   * Retrieves examination details, instructions, eligibility information,
   * and the student's existing attempts.
   */
  const { data, error, isLoading, refetch } = useQuery({ queryKey: ["student-exam", id], queryFn: () => api<Detail>(`/student/exams/${id}`) });

  /*
   * Retrieves leaderboard information for this examination.
   *
   * The query is enabled only after examination details have been loaded.
   * The response includes visibility information, leaderboard entries,
   * and the current student's leaderboard entry when available.
   */
  const board = useQuery({
    queryKey: ["student-leaderboard", id],
    queryFn: () => api<{ visible: boolean; items: LeaderRow[]; me: LeaderRow | null }>(`/student/exams/${id}/leaderboard`),
    enabled: !!data,
  });

  // Displays the examination retrieval error and provides a retry action.
  if (error) return <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />;

  // Displays a loading placeholder until examination details are available.
  if (isLoading || !data) return <Skeleton className="h-96" />;

  // Extracts the examination information from the response.
  const { exam } = data;

  // Determines whether the student already has an active attempt.
  const resume = !!exam.active_attempt_id;

  /*
   * Starts a new examination attempt through the student API.
   *
   * On success, navigates to the newly created attempt page.
   * On failure, displays an error notification, refreshes examination
   * details, and rethrows the error to the calling component.
   */
  async function start() {
    try {
      const res = await api<{ attempt_id: string }>(`/student/exams/${id}/start`, { method: "POST" });
      router.push(`/exam/${res.attempt_id}`);
    } catch (e) {
      toast.error(errorMessage(e));
      refetch();
      throw e;
    }
  }

  return (
    <>
      {/* Displays the examination title, description, and current phase. */}
      <PageHeader title={exam.title} description={exam.description} actions={<PhaseBadge phase={exam.phase} />} />

      {/* Organizes the main examination information and supplementary controls. */}
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          {/*
           * Displays examination instructions and the assessment rules.
           *
           * The information includes the duration, autosave behavior,
           * attempt limit, pass threshold, negative marking policy,
           * and result publication policy.
           */}
          <Card>
            <CardHeader>
              <CardTitle>Instructions</CardTitle>
            </CardHeader>
            <CardContent>
              {/* Preserves line breaks in the supplied examination instructions. */}
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{data.instructions || "No special instructions."}</p>

              {/* Presents the examination rules and assessment settings. */}
              <ul className="mt-4 space-y-1.5 rounded-lg bg-muted p-4 text-sm">
                <li>⏱ You have <strong>{exam.duration_minutes} minutes</strong> once you start. The timer keeps running if you close the page.</li>
                <li>💾 Answers are saved automatically. You can resume if you are disconnected.</li>
                <li>🔁 Attempts allowed: <strong>{exam.max_attempts}</strong> ({exam.attempts_used} used).</li>
                <li>🎯 Pass mark: <strong>{exam.pass_percentage}%</strong>.</li>

                {/* Displays the negative marking rule only when enabled. */}
                {data.negative_marking && <li className="text-danger">⚠ Wrong answers lose marks. Unanswered questions cost nothing.</li>}

                {/* Explains when the examination results will become available. */}
                <li>📊 Results: {data.result_visibility === "immediate" ? "shown right after you submit" : data.result_visibility === "after_end" ? "available after the exam window closes" : "released by your instructor"}.</li>
              </ul>
            </CardContent>
          </Card>

          {/*
           * Displays the examination leaderboard only when the API
           * indicates that leaderboard information is visible.
           */}
          {board.data?.visible && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Trophy className="size-4 text-warning" /> Leaderboard
                </CardTitle>
              </CardHeader>
              <CardContent>
                {/* Lists the available leaderboard entries and their performance. */}
                <Table>
                  <thead>
                    <tr>
                      <Th>#</Th>
                      <Th>Student</Th>
                      <Th>Score</Th>
                      <Th>Time</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {/*
                     * Renders each leaderboard entry.
                     * Highlights the current student's row when its
                     * student identifier matches the returned personal entry.
                     */}
                    {board.data.items.map((r) => (
                      <tr key={r.student_id} className={r.student_id === board.data?.me?.student_id ? "bg-primary-soft" : undefined}>
                        <Td className="font-semibold tabular-nums">{r.rank}</Td>
                        <Td>{r.name}</Td>
                        <Td className="tabular-nums">{r.percentage}%</Td>
                        <Td className="text-muted-foreground">{formatDuration(r.time_taken_secs)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>

                {/* Displays the student's own rank when included in the response. */}
                {board.data.me && <p className="mt-3 text-sm text-muted-foreground">Your rank: <strong>#{board.data.me.rank}</strong></p>}
              </CardContent>
            </Card>
          )}
        </div>

        {/*
         * Provides examination metadata and attempt-related actions.
         * The sidebar remains sticky on larger screens while scrolling.
         */}
        <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <Card>
            <CardContent className="space-y-3 pt-5 text-sm">
              {/* Displays the examination's question count and total marks. */}
              <div className="flex justify-between"><span className="text-muted-foreground">Questions</span><span>{exam.question_count}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Total marks</span><span>{formatNumber(exam.total_marks)}</span></div>

              {/* Displays the examination's scheduled opening and closing times. */}
              <div className="flex justify-between"><span className="text-muted-foreground">Opens</span><span>{formatDateTime(exam.start_at)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Closes</span><span>{formatDateTime(exam.end_at)}</span></div>

              {/*
               * Provides the appropriate action based on examination
               * eligibility and whether an active attempt already exists.
               */}
              {exam.can_start ? (
                resume ? (
                  /* Navigates directly to the existing active attempt. */
                  <Button className="w-full" asChild>
                    <Link href={`/exam/${exam.active_attempt_id}`}>Resume attempt</Link>
                  </Button>
                ) : (
                  /*
                   * Opens the confirmation dialog before initiating
                   * a new examination attempt.
                   */
                  <Button className="w-full" onClick={() => setConfirm(true)}>
                    Start examination
                  </Button>
                )
              ) : (
                /*
                 * Explains why a new attempt cannot be started based
                 * on the examination phase or attempt eligibility.
                 */
                <p className="flex items-start gap-2 rounded-lg bg-muted p-3 text-muted-foreground">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {exam.phase === "upcoming" ? "This examination has not opened yet." : exam.phase === "closed" ? "This examination has closed." : "You have used all your attempts."}
                </p>
              )}
            </CardContent>
          </Card>

          {/*
           * Displays the student's existing attempts when at least
           * one attempt is included in the examination detail response.
           */}
          {data.attempts.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Your attempts</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="divide-y text-sm">
                  {/*
                   * Lists previous attempts with their attempt numbers,
                   * start timestamps, and current statuses.
                   */}
                  {data.attempts.map((a) => (
                    <li key={a.id} className="flex items-center justify-between py-2">
                      <span>
                        #{a.attempt_no} <span className="text-xs text-muted-foreground">{formatDateTime(a.started_at)}</span>
                      </span>

                      {/*
                       * Submitted attempts link to their result pages.
                       * In-progress attempts are identified with a status badge.
                       */}
                      {a.status === "submitted" ? (
                        <Link href={`/student/results/${a.id}`} className="text-primary hover:underline">
                          Result
                        </Link>
                      ) : (
                        <Badge tone="warning">In progress</Badge>
                      )}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </aside>
      </div>

      {/*
       * Confirms the student's intention before starting a new attempt.
       *
       * The dialog communicates that the examination timer starts
       * immediately and cannot be paused. Confirmation invokes start().
       */}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        tone="default"
        title="Start the examination?"
        description={`Your ${exam.duration_minutes}-minute timer begins immediately and cannot be paused.`}
        confirmLabel="Start now"
        onConfirm={start}
      />
    </>
  );
}
