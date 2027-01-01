
/*
============================================================================
New Examination Page
============================================================================

Purpose:
  Provides the administrator interface for creating a new examination.

Responsibilities:
  - Display the examination creation page heading.
  - Render the reusable examination form.
  - Configure the form submission label.
  - Invalidate cached examination queries after a successful save.
  - Navigate to the newly created examination's paper configuration tab.

============================================================================
*/

"use client";

import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/page-header";
import { ExamForm } from "@/components/examination/exam-form";

/*
 * Renders the new examination creation page.
 *
 * Provides navigation and query-cache access to the examination form
 * so that a successfully saved examination can be opened for paper
 * configuration.
 */
export default function NewExamPage() {
  // Provides navigation to the newly created examination.
  const router = useRouter();

  // Provides access to the TanStack Query cache.
  const qc = useQueryClient();

  return (
    <>
      {/* Displays the examination creation heading and description. */}
      <PageHeader title="New examination" description="Set the schedule and rules, then build the paper." />

      {/* Renders the examination form and handles successful creation. */}
      <ExamForm
        submitLabel="Create and continue to paper"
        onSaved={(e) => {
          // Invalidates cached examination queries so they can refresh.
          qc.invalidateQueries({ queryKey: ["exams"] });

          // Opens the newly created examination's paper configuration tab.
          router.push(`/admin/exams/${e.id}?tab=paper`);
        }}
      />
    </>
  );
}
