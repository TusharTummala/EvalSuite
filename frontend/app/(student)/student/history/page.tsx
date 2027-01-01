
"use client";

/*
============================================================================
Student Examination History Page
============================================================================

Purpose:
  Displays the examination attempts made by the authenticated student.

Responsibilities:
  - Retrieve the student's examination attempt history.
  - Handle loading, error, and empty-history states.
  - Display examination names, attempt numbers, and start times.
  - Show scores and pass/fail status when results are visible.
  - Indicate pending result releases and in-progress attempts.
  - Provide navigation to resume active attempts or view submitted results.

============================================================================
*/

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { ListSkeleton } from "@/components/ui/skeleton";
import { Table, Td, Th } from "@/components/ui/table";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/format";
import type { HistoryItem } from "@/types/api";

/*
 * Fetches and displays the student's examination attempt history.
 *
 * Each attempt is presented with its current status, available result
 * information, and a link to the appropriate examination page.
 */
export default function HistoryPage() {
  /*
   * Retrieves all examination attempts associated with the student.
   *
   * The API response contains an items array, which is extracted
   * for rendering in the history table.
   */
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["student-history"], queryFn: async () => (await api<{ items: HistoryItem[] }>("/student/attempts")).items });

  return (
    <>
      {/* Introduces the examination history page. */}
      <PageHeader title="History" description="Every attempt you have made." />

      {/* Displays API errors and provides an option to retry the request. */}
      {error && <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />}

      {/* Displays a list placeholder while attempt history is loading. */}
      {isLoading && <ListSkeleton />}

      {/* Displays an informative empty state when no attempts are available. */}
      {data && data.length === 0 && <EmptyState icon={<History className="size-8" />} title="No attempts yet">Attempts you start will be listed here.</EmptyState>}

      {/*
       * Renders the attempt history table when at least one attempt
       * is available.
       */}
      {data && data.length > 0 && (
        <Table>
          <thead>
            <tr>
              <Th>Examination</Th>
              <Th>Attempt</Th>
              <Th>Started</Th>
              <Th>Score</Th>
              <Th>Result</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {/*
             * Renders one row per examination attempt, using the
             * attempt identifier as the React list key.
             */}
            {data.map((h) => (
              <tr key={h.attempt_id}>
                {/* Displays the examination title. */}
                <Td className="font-medium">{h.exam_title}</Td>

                {/* Displays the attempt number. */}
                <Td>#{h.attempt_no}</Td>

                {/* Formats and displays the attempt start timestamp. */}
                <Td className="text-muted-foreground">{formatDateTime(h.started_at)}</Td>

                {/*
                 * Displays no score for an in-progress attempt.
                 * For submitted attempts, shows the score only when
                 * the result is visible; otherwise indicates pending release.
                 */}
                <Td className="tabular-nums">
                  {h.status === "in_progress" ? "—" : h.result_visible ? `${formatNumber(h.score ?? 0)} / ${formatNumber(h.total_marks ?? 0)} (${h.percentage}%)` : <span className="text-muted-foreground">Pending release</span>}
                </Td>

                {/*
                 * Displays the attempt status.
                 * In-progress attempts receive a warning badge.
                 * Visible results show pass/fail status, while results
                 * that have not been released are marked as submitted.
                 */}
                <Td>
                  {h.status === "in_progress" ? <Badge tone="warning">In progress</Badge> : h.result_visible ? <Badge tone={h.passed ? "success" : "danger"}>{h.passed ? "Pass" : "Fail"}</Badge> : <Badge>Submitted</Badge>}
                </Td>

                {/*
                 * Provides context-sensitive navigation:
                 * active attempts can be resumed, while other attempts
                 * link to their corresponding result page.
                 */}
                <Td className="text-right">
                  {h.status === "in_progress" ? (
                    <Link className="text-primary hover:underline" href={`/exam/${h.attempt_id}`}>Resume</Link>
                  ) : (
                    <Link className="text-primary hover:underline" href={`/student/results/${h.attempt_id}`}>View</Link>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
