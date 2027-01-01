"use client";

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

export default function AnalyticsPage() {
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["student-analytics"], queryFn: () => api<StudentAnalytics>("/student/analytics") });
  return (
    <>
      <PageHeader title="Performance" description="Based on results that have been released to you." />
      {error && <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />}
      {isLoading && <Skeleton className="h-64" />}
      {data && data.attempts_completed === 0 && <EmptyState icon={<BarChart3 className="size-8" />} title="No results yet">Complete an examination to see your analytics.</EmptyState>}
      {data && data.attempts_completed > 0 && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Exams completed" value={data.attempts_completed} />
            <StatCard label="Average" value={`${data.average_percentage}%`} />
            <StatCard label="Pass rate" value={`${data.pass_rate}%`} />
            <StatCard label="Time spent" value={formatDuration(data.total_time_secs)} />
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Score trend</CardTitle>
              <CardDescription>Your most recent results. Green = pass, red = fail.</CardDescription>
            </CardHeader>
            <CardContent>
              <TrendChart label="Score percentage per attempt over time" points={data.trend.map((t) => ({ x: t.exam_title, y: t.percentage, pass: t.passed }))} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Subject accuracy</CardTitle>
              <CardDescription>Share of questions answered correctly.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {data.subjects.map((s) => (
                <div key={s.subject_id}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="font-medium">{s.subject_name}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {s.accuracy}% · {s.correct}/{s.correct + s.incorrect + s.unanswered}
                    </span>
                  </div>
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
