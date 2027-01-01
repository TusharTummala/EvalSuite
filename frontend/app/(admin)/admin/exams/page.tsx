
/*
============================================================================
Examination Management
============================================================================

Purpose:
  Provides administrators with an overview of examinations and their
  current lifecycle status.

Responsibilities:
  - Retrieve paginated examination summaries from the administration API.
  - Filter examinations by draft, published, or archived status.
  - Display examination schedules, paper details, and attempt counts.
  - Navigate to examination creation and management pages.
  - Provide access to results for non-draft examinations.
  - Support pagination while retaining previous query data.
  - Display loading, empty, and API error states.

============================================================================
*/

"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, FileText, Plus } from "lucide-react";
import { PhaseBadge } from "@/components/examination/phase-badge";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/input";
import { ListSkeleton } from "@/components/ui/skeleton";
import { Table, Td, Th } from "@/components/ui/table";
import { api, errorMessage, qs } from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/format";
import type { ExamSummary, Page } from "@/types/api";

/*
 * Renders the administrator examination listing page.
 *
 * Manages examination status filtering and pagination, retrieves the
 * corresponding examination summaries, and provides navigation to
 * examination management and results pages.
 */
export default function ExamsPage() {
  // Stores the selected examination status filter.
  const [status, setStatus] = useState("");

  // Tracks the current examination results page.
  const [page, setPage] = useState(1);

  /*
   * Retrieves paginated examination summaries using the selected status
   * and page number.
   *
   * Retains the previous query data while a new filter or page is loading.
   */
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["exams", status, page],
    queryFn: () => api<Page<ExamSummary>>(`/admin/exams${qs({ status, page, limit: 15 })}`),
    placeholderData: (p) => p,
  });

  return (
    <>
      {/* Displays the examination management heading and creation action. */}
      <PageHeader
        title="Examinations"
        description="Create, schedule and review examinations."
        actions={
          <Button asChild>
            <Link href="/admin/exams/new">
              <Plus className="size-4" /> New examination
            </Link>
          </Button>
        }
      />

      {/* Provides filtering by examination lifecycle status. */}
      <div className="mb-4">
        <Select
          aria-label="Filter by status"
          className="w-48"
          value={status}
          onChange={(e) => {
            // Updates the selected status and resets pagination.
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All examinations</option>
          <option value="draft">Drafts</option>
          <option value="published">Published</option>
          <option value="archived">Archived</option>
        </Select>
      </div>

      {/* Displays API errors and allows the examination query to be retried. */}
      {error && <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />}

      {/* Displays loading, empty, or populated examination-list states. */}
      {isLoading ? (
        <ListSkeleton />
      ) : data && data.items.length === 0 ? (
        <EmptyState icon={<FileText className="size-8" />} title="No examinations yet">
          Create your first examination, choose its questions and publish it.
        </EmptyState>
      ) : (
        data && (
          <>
            {/* Displays examination details and available management actions. */}
            <Table>
              <thead>
                <tr>
                  <Th>Title</Th>
                  <Th>Status</Th>
                  <Th>Window</Th>
                  <Th>Paper</Th>
                  <Th>Attempts</Th>
                  <Th className="text-right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((e) => (
                  <tr key={e.id}>
                    {/* Links the examination title to its management page. */}
                    <Td className="font-medium">
                      <Link href={`/admin/exams/${e.id}`} className="hover:text-primary hover:underline">
                        {e.title}
                      </Link>
                    </Td>

                    {/* Displays the examination phase indicator. */}
                    <Td>
                      <PhaseBadge phase={e.phase} />
                    </Td>

                    {/* Displays the scheduled examination start and end times. */}
                    <Td className="text-xs text-muted-foreground">
                      {formatDateTime(e.start_at)}
                      <br />→ {formatDateTime(e.end_at)}
                    </Td>

                    {/* Displays question count, total marks when positive, and duration. */}
                    <Td className="text-sm">
                      {e.question_count} Q{e.total_marks > 0 && <span className="text-muted-foreground"> · {formatNumber(e.total_marks)} marks</span>}
                      <span className="block text-xs text-muted-foreground">{e.duration_minutes} min</span>
                    </Td>

                    {/* Displays the number of recorded examination attempts. */}
                    <Td className="tabular-nums">{e.attempts_count}</Td>

                    {/* Provides conditional results access and examination management navigation. */}
                    <Td>
                      <div className="flex justify-end gap-1">
                        {/* Shows the results link for examinations that are not drafts. */}
                        {e.status !== "draft" && (
                          <Button variant="ghost" size="sm" asChild>
                            <Link href={`/admin/exams/${e.id}/results`}>
                              <BarChart3 className="size-4" /> Results
                            </Link>
                          </Button>
                        )}

                        {/* Opens the examination management page. */}
                        <Button variant="secondary" size="sm" asChild>
                          <Link href={`/admin/exams/${e.id}`}>Manage</Link>
                        </Button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>

            {/* Provides navigation through the paginated examination results. */}
            <Pagination page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
          </>
        )
      )}
    </>
  );
}
