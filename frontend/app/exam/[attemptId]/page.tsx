
"use client";

/*
============================================================================
Student Examination Page
============================================================================

Purpose:
  Loads an individual student examination attempt and renders the
  examination interface when the attempt is in progress.

Responsibilities:
  - Retrieve the attempt ID from the route parameters.
  - Fetch the attempt state from the backend.
  - Configure query caching and refetch behavior for examination attempts.
  - Redirect submitted attempts to their result page.
  - Display loading placeholders while attempt data is unavailable.
  - Display an error state with a retry action when retrieval fails.
  - Pass an active attempt to the examination runner.

============================================================================
*/

import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { ExamRunner } from "@/components/examination/exam-runner";
import { ErrorState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { api, errorMessage } from "@/lib/api";
import type { AttemptView } from "@/types/api";

/*
 * Represents the possible responses from the attempt retrieval endpoint.
 *
 * Submitted attempts provide their ID for result-page navigation.
 * In-progress attempts include the data required by the examination runner.
 */
type Response = { status: "submitted"; attempt_id: string } | { status: "in_progress"; attempt: AttemptView };

/*
============================================================================
Examination Attempt Page
============================================================================
*/

/*
 * Retrieves and displays a student's examination attempt.
 *
 * The page handles initial data retrieval and navigation for submitted
 * attempts. Once an in-progress attempt is loaded, ExamRunner takes
 * responsibility for the interactive examination experience.
 */
export default function ExamPage() {
  // Retrieves the dynamic attempt ID from the current route.
  const { attemptId } = useParams<{ attemptId: string }>();

  // Provides client-side navigation to the examination result page.
  const router = useRouter();

  /*
   * Fetches the attempt from the backend.
   *
   * Query configuration:
   *   - queryKey: Associates cached data with the specific attempt.
   *   - staleTime: Infinity prevents automatic staleness-based refetching.
   *   - gcTime: 0 disables retention of inactive cached query data.
   *   - refetchOnMount: Always requests fresh data when the component mounts.
   *
   * The examination runner manages the active attempt state after loading.
   * A page refresh therefore retrieves the attempt from the backend again.
   */
  const { data, error, refetch } = useQuery({
    queryKey: ["attempt", attemptId],
    queryFn: () => api<Response>(`/student/attempts/${attemptId}`),
    staleTime: Infinity,
    gcTime: 0,
    refetchOnMount: "always",
  });

  /*
   * Redirects attempts that the backend reports as submitted.
   *
   * Replaces the current browser history entry with the corresponding
   * result page rather than adding another navigation entry.
   */
  useEffect(() => {
    if (data?.status === "submitted") router.replace(`/student/results/${attemptId}`);
  }, [data, attemptId, router]);

  /*
   * Displays the retrieval error with an action that retries the query.
   *
   * ErrorState receives a formatted message and invokes refetch when
   * the user requests another attempt.
   */
  if (error) {
    return (
      <main className="mx-auto max-w-lg p-6">
        <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />
      </main>
    );
  }

  /*
   * Displays loading placeholders while attempt data is unavailable
   * or while a submitted attempt is being redirected to its results.
   */
  if (!data || data.status === "submitted") {
    return (
      <main className="mx-auto max-w-3xl space-y-3 p-6" role="status" aria-label="Loading examination">
        <Skeleton className="h-12" />
        <Skeleton className="h-72" />
      </main>
    );
  }

  /*
   * Hands the loaded in-progress attempt to the examination runner.
   * The runner handles question navigation, answer updates, autosaving,
   * countdown behavior, and submission.
   */
  return <ExamRunner attempt={data.attempt} />;
}
