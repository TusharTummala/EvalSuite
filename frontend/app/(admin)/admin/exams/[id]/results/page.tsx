
/*
============================================================================
Examination Results and Analytics
============================================================================

Purpose:
  Provides administrators with examination results, leaderboard rankings,
  and performance analytics for a specific examination.

Responsibilities:
  - Retrieve examination results and associated student submissions.
  - Retrieve examination-level performance analytics.
  - Retrieve leaderboard data when the leaderboard tab is selected.
  - Display attempt scores, pass/fail outcomes, and submission details.
  - Export examination results in CSV format.
  - Display examination performance statistics.
  - Present ranked student performance.
  - Visualize score distribution across percentage ranges.
  - Display question-level accuracy and response statistics.
  - Provide navigation back to examination management.
  - Display loading, empty, and error states where implemented.

============================================================================
*/

"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Download, Trophy } from "lucide-react";
import { Histogram } from "@/components/dashboard/bar-chart";
import { StatCard } from "@/components/dashboard/stat-card";
import { PageHeader } from "@/components/layout/page-header";
import { DifficultyBadge } from "@/components/question-bank/question-preview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { ListSkeleton } from "@/components/ui/skeleton";
import { Table, Td, Th } from "@/components/ui/table";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime, formatDuration, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ExamAnalytics, LeaderRow, ResultRow } from "@/types/api";

// Defines the available examination results page sections.
type Tab = "results" | "leaderboard" | "analytics";

/*
 * Renders the results and analytics interface for a specific examination.
 *
 * Manages tab selection and retrieves examination results, analytics,
 * and leaderboard information through separate queries.
 */
export default function ExamResultsPage() {
  // Retrieves the examination ID from the dynamic route segment.
  const { id } = useParams<{ id: string }>();

  // Tracks the currently selected results page section.
  const [tab, setTab] = useState<Tab>("results");

  /*
   * Retrieves the examination details and individual student results.
   *
   * The returned data includes examination scoring configuration and
   * the result records displayed in the Results tab.
   */
  const results = useQuery({
    queryKey: ["exam-results", id],
    queryFn: () => api<{ exam: { title: string; total_marks: number; pass_percentage: number }; items: ResultRow[] }>(`/admin/exams/${id}/results`),
  });

  /*
   * Retrieves aggregate examination performance analytics.
   *
   * The returned data is used for summary statistics, score distribution,
   * and question-level accuracy analysis.
   */
  const analytics = useQuery({ queryKey: ["exam-analytics", id], queryFn: () => api<ExamAnalytics>(`/admin/exams/${id}/analytics`) });

  /*
   * Retrieves leaderboard entries only when the Leaderboard tab is active.
   *
   * The enabled condition prevents the leaderboard query from running
   * while another tab is selected.
   */
  const board = useQuery({
    queryKey: ["exam-leaderboard", id],
    queryFn: () => api<{ items: LeaderRow[] }>(`/admin/exams/${id}/leaderboard`),
    enabled: tab === "leaderboard",
  });

  // Provides convenient access to the retrieved analytics data.
  const a = analytics.data;

  // Defines the available tabs and their display labels.
  const tabs: { key: Tab; label: string }[] = [
    { key: "results", label: "Results" },
    { key: "leaderboard", label: "Leaderboard" },
    { key: "analytics", label: "Analytics" },
  ];

  return (
    <>
      {/* Provides navigation back to the current examination management page. */}
      <Link href={`/admin/exams/${id}`} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Back to examination
      </Link>

      {/* Displays the examination title when available and provides CSV export. */}
      <PageHeader
        title={results.data ? `${results.data.exam.title} — results` : "Results"}
        actions={
          <Button variant="secondary" asChild>
            <a href={`/api/v1/admin/exams/${id}/results/export`} download>
              <Download className="size-4" /> Export CSV
            </a>
          </Button>
        }
      />

      {/* Displays errors from the examination results query. */}
      {results.error && <ErrorState message={errorMessage(results.error)} />}

      {/* Displays aggregate examination performance statistics when available. */}
      {a && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* Shows the number of attempts and participating students. */}
          <StatCard label="Attempts" value={a.attempts} hint={`${a.students} student(s)`} />

          {/* Shows average, highest, and lowest percentages. */}
          <StatCard label="Average score" value={`${a.average_percentage}%`} hint={`High ${a.highest_percentage}% · Low ${a.lowest_percentage}%`} />

          {/* Shows the overall examination pass rate. */}
          <StatCard label="Pass rate" value={`${a.pass_rate}%`} />

          {/* Shows the average time taken across attempts. */}
          <StatCard label="Average time" value={formatDuration(a.average_time_secs)} />
        </div>
      )}

      {/* Provides navigation between results, leaderboard, and analytics sections. */}
      <div role="tablist" className="mb-5 flex gap-1 border-b">
        {tabs.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)} className={cn("-mb-px cursor-pointer border-b-2 px-4 py-2 text-sm font-medium", tab === t.key ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {t.label}
          </button>
        ))}
      </div>

      {/* Displays individual student submissions in the Results tab. */}
      {tab === "results" &&
        (results.isLoading ? (
          // Shows a loading placeholder while results are being retrieved.
          <ListSkeleton />
        ) : results.data && results.data.items.length === 0 ? (
          // Displays an empty state when no result records are available.
          <EmptyState title="No submissions yet">Results appear here once students submit.</EmptyState>
        ) : (
          results.data && (
            <Table>
              <thead>
                <tr>
                  <Th>Student</Th>
                  <Th>Attempt</Th>
                  <Th>Score</Th>
                  <Th>Result</Th>
                  <Th>C / W / U</Th>
                  <Th>Time</Th>
                  <Th>Submitted</Th>
                </tr>
              </thead>
              <tbody>
                {results.data.items.map((r) => (
                  <tr key={r.attempt_id}>
                    {/* Displays student identity information. */}
                    <Td>
                      <p className="font-medium">{r.student_name}</p>
                      <p className="text-xs text-muted-foreground">{r.student_email}</p>
                    </Td>

                    {/* Displays the student's attempt sequence number. */}
                    <Td>#{r.attempt_no}</Td>

                    {/* Displays the obtained score, maximum marks, and percentage. */}
                    <Td className="tabular-nums">
                      {formatNumber(r.score)} / {formatNumber(r.total_marks)} <span className="text-muted-foreground">({r.percentage}%)</span>
                    </Td>

                    {/* Displays the pass or fail outcome. */}
                    <Td>
                      <Badge tone={r.passed ? "success" : "danger"}>{r.passed ? "Pass" : "Fail"}</Badge>
                    </Td>

                    {/* Displays correct, incorrect, and unanswered question counts. */}
                    <Td className="tabular-nums text-muted-foreground">
                      {r.correct} / {r.incorrect} / {r.unanswered}
                    </Td>

                    {/* Displays the time taken to complete the attempt. */}
                    <Td className="text-muted-foreground">{formatDuration(r.time_taken_secs)}</Td>

                    {/* Displays the submission timestamp and timeout indicator when applicable. */}
                    <Td className="text-xs text-muted-foreground">
                      {formatDateTime(r.submitted_at)}
                      {r.submit_reason === "timeout" && <Badge tone="warning" className="ml-1">auto</Badge>}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )
        ))}

      {/* Displays ranked student performance in the Leaderboard tab. */}
      {tab === "leaderboard" &&
        (board.isLoading ? (
          // Shows a loading placeholder while leaderboard data is retrieved.
          <ListSkeleton />
        ) : board.data && board.data.items.length === 0 ? (
          // Displays an empty state when no ranked attempts are available.
          <EmptyState icon={<Trophy className="size-8" />} title="No ranked attempts yet" />
        ) : (
          board.data && (
            <Table>
              <thead>
                <tr>
                  <Th>Rank</Th>
                  <Th>Student</Th>
                  <Th>Best score</Th>
                  <Th>Time</Th>
                </tr>
              </thead>
              <tbody>
                {board.data.items.map((r) => (
                  <tr key={r.student_id}>
                    {/* Displays the student's leaderboard position. */}
                    <Td className="font-semibold tabular-nums">{r.rank}</Td>

                    {/* Displays the student's name. */}
                    <Td>{r.name}</Td>

                    {/* Displays the leaderboard score, maximum marks, and percentage. */}
                    <Td className="tabular-nums">
                      {formatNumber(r.score)} / {formatNumber(r.total_marks)} ({r.percentage}%)
                    </Td>

                    {/* Displays the time associated with the leaderboard entry. */}
                    <Td className="text-muted-foreground">{formatDuration(r.time_taken_secs)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )
        ))}

      {/* Displays aggregate performance visualizations in the Analytics tab. */}
      {tab === "analytics" && a && (
        <div className="space-y-6">
          {/* Visualizes the distribution of attempts across score ranges. */}
          <Card>
            <CardHeader>
              <CardTitle>Score distribution</CardTitle>
            </CardHeader>
            <CardContent>
              <Histogram label="Number of attempts per score range" data={a.distribution.map((d) => ({ label: d.range.split("-")[0], value: d.count }))} />
              <p className="mt-2 text-center text-xs text-muted-foreground">Score range (% — lower bound of each 10% band)</p>
            </CardContent>
          </Card>

          {/* Displays response accuracy and difficulty for individual questions. */}
          <Card>
            <CardHeader>
              <CardTitle>Question accuracy</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="divide-y">
                {a.questions.map((q, i) => (
                  <li key={q.question_id} className="grid items-center gap-3 py-3 sm:grid-cols-[1fr_12rem]">
                    {/* Displays question text, difficulty, and response counts. */}
                    <div>
                      <p className="line-clamp-2 text-sm">
                        <span className="font-semibold">Q{i + 1}.</span> {q.text}
                      </p>
                      <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                        <DifficultyBadge value={q.difficulty} /> {q.correct} correct · {q.incorrect} wrong · {q.unanswered} skipped
                      </p>
                    </div>

                    {/* Displays question accuracy and a corresponding progress indicator. */}
                    <div>
                      <p className="mb-1 text-right text-sm tabular-nums">{q.accuracy}%</p>
                      <Progress value={q.accuracy} tone={q.accuracy >= 60 ? "success" : q.accuracy >= 35 ? "warning" : "danger"} label={`Accuracy for question ${i + 1}`} />
                    </div>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}
