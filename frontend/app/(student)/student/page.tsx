
"use client";

/*
============================================================================
Student Dashboard
============================================================================

Purpose:
  Provides students with an overview of their examination activity,
  performance statistics, and available examination opportunities.

Responsibilities:
  - Retrieve the current student's profile information.
  - Load available and scheduled examinations.
  - Retrieve student performance analytics.
  - Identify examinations with active attempts.
  - Display examination resumption actions.
  - Present completed attempts, average score, best score, and pass rate.
  - Display available and upcoming examinations.
  - Handle examination loading and retrieval errors.

============================================================================
*/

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

/*
============================================================================
Dashboard Component
============================================================================
*/

/*
 * Renders the student dashboard using profile, examination, and analytics
 * data retrieved from the application API.
 *
 * Separates examinations into active, currently available, and upcoming
 * groups to provide appropriate navigation and status information.
 */
export default function StudentDashboard() {
  /*
   * Retrieves the current authenticated student's profile.
   *
   * The student's first name is used in the dashboard greeting.
   */
  const { data: me } = useMe();

  /*
   * Retrieves the student's examination list.
   *
   * Extracts the items array from the API response for use in the
   * dashboard's examination status filtering.
   */
  const exams = useQuery({ queryKey: ["student-exams"], queryFn: async () => (await api<{ items: StudentExamItem[] }>("/student/exams")).items });

  /*
   * Retrieves the student's examination performance analytics.
   *
   * The returned statistics are used to populate the dashboard summary
   * cards.
   */
  const stats = useQuery({ queryKey: ["student-analytics"], queryFn: () => api<StudentAnalytics>("/student/analytics") });

  /*
   * Identifies an examination with an active attempt.
   *
   * Uses the first examination containing an active_attempt_id.
   */
  const active = exams.data?.find((e) => e.active_attempt_id);

  /*
   * Identifies examinations that are currently open, can be started,
   * and do not already have an active attempt.
   */
  const open = exams.data?.filter((e) => e.phase === "open" && e.can_start && !e.active_attempt_id) ?? [];

  /*
   * Identifies examinations scheduled for a future phase.
   */
  const upcoming = exams.data?.filter((e) => e.phase === "upcoming") ?? [];

  /*
  ==========================================================================
  Dashboard Interface
  ==========================================================================
  */

  return (
    <>
      {/* Displays a personalized greeting and dashboard description. */}
      <PageHeader title={`Hello, ${me?.name.split(" ")[0] ?? ""}`} description="Here's what's happening with your examinations." />

      {/* Displays examination retrieval errors with a retry action. */}
      {exams.error && <ErrorState message={errorMessage(exams.error)} onRetry={() => exams.refetch()} />}

      {/* Highlights an examination that the student can resume. */}
      {active && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary-soft p-4">
          <div>
            <p className="font-medium text-primary">You have an examination in progress</p>
            <p className="text-sm text-muted-foreground">{active.title} — your answers are saved; pick up where you left off.</p>
          </div>

          {/* Navigates directly to the active examination attempt. */}
          <Button asChild>
            <Link href={`/exam/${active.active_attempt_id}`}>Resume now</Link>
          </Button>
        </div>
      )}

      {/* Displays the student's examination performance summary. */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Number of completed examination attempts. */}
        <StatCard label="Completed" value={stats.data?.attempts_completed ?? "–"} icon={<ClipboardList className="size-5" />} />

        {/* Average percentage across the student's examination results. */}
        <StatCard label="Average score" value={stats.data ? `${stats.data.average_percentage}%` : "–"} icon={<Target className="size-5" />} />

        {/* Highest percentage reported by the analytics endpoint. */}
        <StatCard label="Best score" value={stats.data ? `${stats.data.best_percentage}%` : "–"} icon={<Award className="size-5" />} />

        {/* Overall pass rate reported by the analytics endpoint. */}
        <StatCard label="Pass rate" value={stats.data ? `${stats.data.pass_rate}%` : "–"} icon={<CheckCircle2 className="size-5" />} />
      </div>

      {/* Lists examinations that students can currently start. */}
      <section className="mt-8" aria-labelledby="open-h">
        <h2 id="open-h" className="mb-3 text-lg font-semibold">
          Available now
        </h2>

        {/* Shows a loading placeholder while examination data is loading. */}
        {exams.isLoading ? (
          <Skeleton className="h-40" />
        ) : open.length === 0 ? (
          /* Displays an empty state when no examinations are currently available. */
          <EmptyState title="Nothing to take right now">New examinations appear here when they open.</EmptyState>
        ) : (
          /* Renders a card for each examination that can currently be started. */
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {open.map((e) => (
              <ExamCard key={e.id} exam={e} />
            ))}
          </div>
        )}
      </section>

      {/* Displays examinations whose lifecycle phase is upcoming. */}
      {upcoming.length > 0 && (
        <section className="mt-8" aria-labelledby="up-h">
          <h2 id="up-h" className="mb-3 text-lg font-semibold">
            Coming up
          </h2>

          {/* Renders the scheduled examinations using the shared examination card. */}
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
