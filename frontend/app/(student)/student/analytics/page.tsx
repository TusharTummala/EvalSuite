
"use client";

/*
============================================================================
Student Performance Analytics Page
============================================================================

Purpose:
  Displays the student's examination performance analytics based on
  results that have been released to them.

Responsibilities:
  - Retrieve student performance analytics from the API.
  - Handle loading, error, and empty-result states.
  - Display completed examination count, average score, and pass rate.
  - Summarize the total time spent on completed examinations.
  - Visualize score trends across recent examination attempts.
  - Display subject-wise answer accuracy and performance progress.

============================================================================
*/

import { useQuery } from "@tanstack/react-query";
import { BarChart3 } from "lucide-react";
import { TrendChart } from "@/components/dashboard/bar-chart";
import { StatCard } from "@/components/dashboard/stat-card";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { api, errorMessage } from "@/lib/api";
import { formatDuration } from "@/lib/format";
import type { StudentAnalytics } from "@/types/api";

/*
 * Fetches and renders the student's examination performance analytics.
 *
 * Detailed analytics are displayed when at least one completed attempt
 * is included in the API response.
 */
export default function AnalyticsPage() {
  /*
   * Retrieves the student's analytics from the backend.
   *
   * The response includes overall performance metrics, score trends,
   * and subject-level accuracy statistics.
   */
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["student-analytics"], queryFn: () => api<StudentAnalytics>("/student/analytics") });

  return (
    <>
      {/* Introduces the performance analytics page and its reporting scope. */}
      <PageHeader title="Performance" description="Based on results that have been released to you." />

      {/* Displays API errors and provides an option to retry the request. */}
      {error && <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />}

      {/* Displays a loading placeholder while analytics are being retrieved. */}
      {isLoading && <Skeleton className="h-64" />}

      {/*
       * Displays an empty state when no completed attempts are available
       * in the analytics response.
       */}
      {data && data.attempts_completed === 0 && <EmptyState icon={<BarChart3 className="size-8" />} title="No results yet">Complete an examination to see your analytics.</EmptyState>}

      {/*
       * Renders the performance dashboard when at least one completed
       * examination attempt is available.
       */}
      {data && data.attempts_completed > 0 && (
        <div className="space-y-6">
          {/*
           * Presents the overall performance indicators:
           * completed examinations, average percentage, pass rate,
           * and cumulative examination time.
           */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Exams completed" value={data.attempts_completed} />
            <StatCard label="Average" value={`${data.average_percentage}%`} />
            <StatCard label="Pass rate" value={`${data.pass_rate}%`} />
            <StatCard label="Time spent" value={formatDuration(data.total_time_secs)} />
          </div>

          {/*
           * Displays the student's score trend across examination attempts.
           *
           * Each trend entry provides the examination title, score
           * percentage, and pass/fail outcome to the chart component.
           */}
          <Card>
            <CardHeader>
              <CardTitle>Score trend</CardTitle>
              <CardDescription>Your most recent results. Green = pass, red = fail.</CardDescription>
            </CardHeader>
            <CardContent>
              <TrendChart label="Score percentage per attempt over time" points={data.trend.map((t) => ({ x: t.exam_title, y: t.percentage, pass: t.passed }))} />
            </CardContent>
          </Card>

          {/*
           * Displays subject-level answer accuracy.
           *
           * Each subject includes its accuracy percentage and the
           * breakdown of correct, incorrect, and unanswered questions.
           */}
          <Card>
            <CardHeader>
              <CardTitle>Subject accuracy</CardTitle>
              <CardDescription>Share of questions answered correctly.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {data.subjects.map((s) => (
                <div key={s.subject_id}>
                  {/* Displays the subject name and its accuracy statistics. */}
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="font-medium">{s.subject_name}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {s.accuracy}% · {s.correct}/{s.correct + s.incorrect + s.unanswered}
                    </span>
                  </div>

                  {/*
                   * Visualizes subject accuracy.
                   * The progress indicator uses different tones according
                   * to the accuracy thresholds.
                   */}
                  <Progress value={s.accuracy} tone={s.accuracy >= 60 ? "success" : s.accuracy >= 35 ? "warning" : "danger"} label={`${s.subject_name} accuracy`} />
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}
