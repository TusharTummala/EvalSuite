
/*
============================================================================
Admin Dashboard
============================================================================

Purpose:
  Provides administrators with an overview of the EvalSuite examination
  platform and its recent submission activity.

Responsibilities:
  - Retrieve dashboard statistics from the administration API.
  - Display student, question, examination, and attempt counts.
  - Show draft and archived examination counts alongside published exams.
  - Provide loading placeholders and API error handling.
  - Display recent examination submissions.
  - Show student names, examination details, submission timestamps,
    percentages, and pass/fail outcomes.
  - Provide navigation to examination creation and result pages.

============================================================================
*/

"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, ClipboardList, FileText, Users } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/dashboard/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { Dashboard } from "@/types/api";

/*
 * Renders the administrator dashboard.
 *
 * Fetches dashboard statistics using TanStack Query and presents
 * summary metrics and recent examination submissions.
 */
export default function AdminDashboard() {
  // Retrieves dashboard data and exposes loading, error, and retry states.
  const { data, error, isLoading, refetch } = useQuery({ queryKey: ["admin-dashboard"], queryFn: () => api<Dashboard>("/admin/dashboard") });

  return (
    <>
      {/* Displays the dashboard heading and examination creation action. */}
      <PageHeader
        title="Dashboard"
        description="An overview of your examination platform."
        actions={
          <Button asChild>
            <Link href="/admin/exams/new">New examination</Link>
          </Button>
        }
      />

      {/* Displays API errors and allows administrators to retry the request. */}
      {error && <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />}

      {/* Displays summary-card placeholders while dashboard data is loading. */}
      {isLoading && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      )}

      {/* Renders dashboard statistics and recent submissions when data is available. */}
      {data && (
        <>
          {/* Presents the platform's primary summary metrics. */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* Displays the total number of students. */}
            <StatCard label="Students" value={data.students} icon={<Users className="size-5" />} />

            {/* Displays the number of active questions. */}
            <StatCard label="Active questions" value={data.questions} icon={<BookOpen className="size-5" />} />

            {/* Displays published examinations with draft and archived counts. */}
            <StatCard
              label="Examinations"
              value={data.exams_published}
              icon={<FileText className="size-5" />}
              hint={`${data.exams_draft} draft · ${data.exams_archived} archived`}
            />

            {/* Displays the total number of examination attempts. */}
            <StatCard label="Attempts" value={data.attempts} icon={<ClipboardList className="size-5" />} />
          </div>

          {/* Displays the most recent examination submissions returned by the API. */}
          <Card className="mt-6">
            <CardHeader>
              <CardTitle>Recent submissions</CardTitle>
            </CardHeader>
            <CardContent>
              {/* Shows an empty state when there are no recent submissions. */}
              {data.recent_attempts.length === 0 ? (
                <EmptyState title="No submissions yet">Results appear here as students complete examinations.</EmptyState>
              ) : (
                /* Renders each recent submission with its student and examination details. */
                <ul className="divide-y">
                  {data.recent_attempts.map((a) => (
                    <li key={a.attempt_id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <div>
                        {/* Displays the submitting student's name. */}
                        <p className="font-medium">{a.student_name}</p>

                        {/* Links to the results page for the associated examination. */}
                        <Link href={`/admin/exams/${a.exam_id}/results`} className="text-sm text-primary hover:underline">
                          {a.exam_title}
                        </Link>
                      </div>

                      {/* Displays submission time, percentage, and pass/fail outcome. */}
                      <div className="flex items-center gap-3 text-sm">
                        <span className="text-muted-foreground">{formatDateTime(a.submitted_at)}</span>
                        <span className="tabular-nums font-medium">{a.percentage}%</span>
                        <Badge tone={a.passed ? "success" : "danger"}>{a.passed ? "Pass" : "Fail"}</Badge>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </>
  );
}
