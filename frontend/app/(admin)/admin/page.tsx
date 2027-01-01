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

export default function AdminDashboard() {
  const { data, error, isLoading, refetch } = useQuery({ queryKey: ["admin-dashboard"], queryFn: () => api<Dashboard>("/admin/dashboard") });

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="An overview of your examination platform."
        actions={
          <Button asChild>
            <Link href="/admin/exams/new">New examination</Link>
          </Button>
        }
      />
      {error && <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />}
      {isLoading && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      )}
      {data && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Students" value={data.students} icon={<Users className="size-5" />} />
            <StatCard label="Active questions" value={data.questions} icon={<BookOpen className="size-5" />} />
            <StatCard
              label="Examinations"
              value={data.exams_published}
              icon={<FileText className="size-5" />}
              hint={`${data.exams_draft} draft · ${data.exams_archived} archived`}
            />
            <StatCard label="Attempts" value={data.attempts} icon={<ClipboardList className="size-5" />} />
          </div>
          <Card className="mt-6">
            <CardHeader>
              <CardTitle>Recent submissions</CardTitle>
            </CardHeader>
            <CardContent>
              {data.recent_attempts.length === 0 ? (
                <EmptyState title="No submissions yet">Results appear here as students complete examinations.</EmptyState>
              ) : (
                <ul className="divide-y">
                  {data.recent_attempts.map((a) => (
                    <li key={a.attempt_id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <div>
                        <p className="font-medium">{a.student_name}</p>
                        <Link href={`/admin/exams/${a.exam_id}/results`} className="text-sm text-primary hover:underline">
                          {a.exam_title}
                        </Link>
                      </div>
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
