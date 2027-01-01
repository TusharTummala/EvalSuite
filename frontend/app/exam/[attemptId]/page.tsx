"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { ExamRunner } from "@/components/examination/exam-runner";
import { ErrorState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { api, errorMessage } from "@/lib/api";
import type { AttemptView } from "@/types/api";

type Response = { status: "submitted"; attempt_id: string } | { status: "in_progress"; attempt: AttemptView };

export default function ExamPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const router = useRouter();
  // Fetched once; the runner owns the state afterwards (and always reloads from the server on refresh).
  const { data, error, refetch } = useQuery({
    queryKey: ["attempt", attemptId],
    queryFn: () => api<Response>(`/student/attempts/${attemptId}`),
    staleTime: Infinity,
    gcTime: 0,
    refetchOnMount: "always",
  });

  useEffect(() => {
    if (data?.status === "submitted") router.replace(`/student/results/${attemptId}`);
  }, [data, attemptId, router]);

  if (error) {
    return (
      <main className="mx-auto max-w-lg p-6">
        <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />
      </main>
    );
  }
  if (!data || data.status === "submitted") {
    return (
      <main className="mx-auto max-w-3xl space-y-3 p-6" role="status" aria-label="Loading examination">
        <Skeleton className="h-12" />
        <Skeleton className="h-72" />
      </main>
    );
  }
  return <ExamRunner attempt={data.attempt} />;
}
