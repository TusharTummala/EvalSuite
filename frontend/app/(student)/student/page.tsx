"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Award, CheckCircle2, ClipboardList, Target } from "lucide-react";
import { ExamCard } from "@/components/examination/exam-card";
import { StatCard } from "@/components/dashboard/stat-card";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe } from "@/hooks/use-auth";
import { api, errorMessage } from "@/lib/api";
import type { StudentAnalytics, StudentExamItem } from "@/types/api";

export default function StudentDashboard() {
  const { data: me } = useMe();
  const exams = useQuery({ queryKey: ["student-exams"], queryFn: async () => (await api<{ items: StudentExamItem[] }>("/student/exams")).items });
  const stats = useQuery({ queryKey: ["student-analytics"], queryFn: () => api<StudentAnalytics>("/student/analytics") });

  const active = exams.data?.find((e) => e.active_attempt_id);
  const open = exams.data?.filter((e) => e.phase === "open" && e.can_start && !e.active_attempt_id) ?? [];
  const upcoming = exams.data?.filter((e) => e.phase === "upcoming") ?? [];

  return (
    <>
      <PageHeader title={`Hello, ${me?.name.split(" ")[0] ?? ""}`} description="Here's what's happening with your examinations." />
      {exams.error && <ErrorState message={errorMessage(exams.error)} onRetry={() => exams.refetch()} />}

      {active && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary-soft p-4">
          <div>
            <p className="font-medium text-primary">You have an examination in progress</p>
            <p className="text-sm text-muted-foreground">{active.title} — your answers are saved; pick up where you left off.</p>
          </div>
          <Button asChild>
            <Link href={`/exam/${active.active_attempt_id}`}>Resume now</Link>
          </Button>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Completed" value={stats.data?.attempts_completed ?? "–"} icon={<ClipboardList className="size-5" />} />
        <StatCard label="Average score" value={stats.data ? `${stats.data.average_percentage}%` : "–"} icon={<Target className="size-5" />} />
        <StatCard label="Best score" value={stats.data ? `${stats.data.best_percentage}%` : "–"} icon={<Award className="size-5" />} />
        <StatCard label="Pass rate" value={stats.data ? `${stats.data.pass_rate}%` : "–"} icon={<CheckCircle2 className="size-5" />} />
      </div>

      <section className="mt-8" aria-labelledby="open-h">
        <h2 id="open-h" className="mb-3 text-lg font-semibold">
          Available now
        </h2>
        {exams.isLoading ? (
          <Skeleton className="h-40" />
        ) : open.length === 0 ? (
          <EmptyState title="Nothing to take right now">New examinations appear here when they open.</EmptyState>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {open.map((e) => (
              <ExamCard key={e.id} exam={e} />
            ))}
          </div>
        )}
      </section>

      {upcoming.length > 0 && (
        <section className="mt-8" aria-labelledby="up-h">
          <h2 id="up-h" className="mb-3 text-lg font-semibold">
            Coming up
          </h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {upcoming.map((e) => (
              <ExamCard key={e.id} exam={e} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
