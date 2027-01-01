"use client";

import { useQuery } from "@tanstack/react-query";
import { GraduationCap } from "lucide-react";
import { ExamCard } from "@/components/examination/exam-card";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { api, errorMessage } from "@/lib/api";
import type { Phase, StudentExamItem } from "@/types/api";

const groups: { phase: Phase; title: string }[] = [
  { phase: "open", title: "Open" },
  { phase: "upcoming", title: "Upcoming" },
  { phase: "closed", title: "Closed" },
];

export default function StudentExamsPage() {
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["student-exams"], queryFn: async () => (await api<{ items: StudentExamItem[] }>("/student/exams")).items });
  return (
    <>
      <PageHeader title="Examinations" description="Everything you are eligible to take." />
      {error && <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />}
      {isLoading && <Skeleton className="h-48" />}
      {data && data.length === 0 && <EmptyState icon={<GraduationCap className="size-8" />} title="No examinations yet">Your instructor hasn&apos;t published any examinations for you.</EmptyState>}
      {data &&
        groups.map(({ phase, title }) => {
          const list = data.filter((e) => e.phase === phase);
          if (list.length === 0) return null;
          return (
            <section key={phase} className="mb-8" aria-label={title}>
              <h2 className="mb-3 text-lg font-semibold">
                {title} <span className="text-sm font-normal text-muted-foreground">({list.length})</span>
              </h2>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {list.map((e) => (
                  <ExamCard key={e.id} exam={e} />
                ))}
              </div>
            </section>
          );
        })}
    </>
  );
}
