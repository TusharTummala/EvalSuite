
"use client";

/*
============================================================================
Student Examinations Page
============================================================================

Purpose:
  Displays examinations available to the authenticated student,
  organized according to their current publication phase.

Responsibilities:
  - Retrieve the student's available examinations.
  - Handle loading, error, and empty states.
  - Group examinations into open, upcoming, and closed sections.
  - Display the number of examinations in each group.
  - Render individual examinations using the shared ExamCard component.

============================================================================
*/

import { useQuery } from "@tanstack/react-query";
import { GraduationCap } from "lucide-react";
import { ExamCard } from "@/components/examination/exam-card";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { api, errorMessage } from "@/lib/api";
import type { Phase, StudentExamItem } from "@/types/api";

/*
 * Defines the examination phases displayed on the page.
 *
 * The array also determines the order in which examination groups
 * are rendered.
 */
const groups: { phase: Phase; title: string }[] = [
  { phase: "open", title: "Open" },
  { phase: "upcoming", title: "Upcoming" },
  { phase: "closed", title: "Closed" },
];

/*
 * Fetches and displays examinations available to the student.
 *
 * Examinations are filtered by phase and rendered in separate sections.
 * Groups without examinations are omitted from the page.
 */
export default function StudentExamsPage() {
  /*
   * Retrieves the student's examination list from the API.
   *
   * The items array is extracted from the response for subsequent
   * filtering and rendering.
   */
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["student-exams"], queryFn: async () => (await api<{ items: StudentExamItem[] }>("/student/exams")).items });

  return (
    <>
      {/* Introduces the examination listing page. */}
      <PageHeader title="Examinations" description="Everything you are eligible to take." />

      {/* Displays API errors and allows the student to retry the request. */}
      {error && <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />}

      {/* Displays a loading placeholder while examinations are being retrieved. */}
      {isLoading && <Skeleton className="h-48" />}

      {/* Displays an informative empty state when no examinations are available. */}
      {data && data.length === 0 && <EmptyState icon={<GraduationCap className="size-8" />} title="No examinations yet">Your instructor hasn&apos;t published any examinations for you.</EmptyState>}

      {/*
       * Builds the examination sections when data is available.
       * Each configured phase is filtered independently, and phases
       * with no matching examinations are skipped.
       */}
      {data &&
        groups.map(({ phase, title }) => {
          // Selects examinations belonging to the current phase.
          const list = data.filter((e) => e.phase === phase);

          // Omits the section when no examinations match this phase.
          if (list.length === 0) return null;

          return (
            <section key={phase} className="mb-8" aria-label={title}>
              {/* Displays the phase heading and number of matching examinations. */}
              <h2 className="mb-3 text-lg font-semibold">
                {title} <span className="text-sm font-normal text-muted-foreground">({list.length})</span>
              </h2>

              {/* Renders the examinations in a responsive card grid. */}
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
