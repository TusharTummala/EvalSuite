
/*
============================================================================
Edit Question Page
============================================================================

Purpose:
  Provides the administrator interface for viewing and editing an
  existing question in the question bank.

Responsibilities:
  - Retrieve the question using its route ID.
  - Display loading and API error states.
  - Show the question's usage count across published examinations.
  - Display archived status when applicable.
  - Link to examinations that use the question.
  - Render the reusable question form with the retrieved question data.
  - Inform administrators that changes apply to future examinations,
    while published examination papers retain their snapshots.

============================================================================
*/

"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/page-header";
import { QuestionForm } from "@/components/question-bank/question-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { api, errorMessage } from "@/lib/api";
import type { ExamStatus, Question } from "@/types/api";

/*
 * Renders the editing page for the question identified by the route parameter.
 *
 * Retrieves the question and its examination usage information, then
 * displays the usage details and prepopulates the question form.
 */
export default function EditQuestionPage() {
  // Retrieves the question ID from the dynamic route segment.
  const { id } = useParams<{ id: string }>();

  /*
   * Fetches the question and the examinations that reference it.
   *
   * Uses the question ID as part of the query key so each question has
   * its own cached query entry.
   */
  const { data, error, isLoading } = useQuery({
    queryKey: ["question", id],
    queryFn: () => api<{ question: Question; used_in: { id: string; title: string; status: ExamStatus }[] }>(`/admin/questions/${id}`),
  });

  return (
    <>
      {/* Displays the page heading and explains the effect of question edits. */}
      <PageHeader title="Edit question" description="Changes apply to future examinations only; published papers keep their snapshot." />

      {/* Displays the question retrieval error when the query fails. */}
      {error && <ErrorState message={errorMessage(error)} />}

      {/* Displays a loading placeholder while the question is being retrieved. */}
      {isLoading && <Skeleton className="h-96" />}

      {/* Renders the usage details and edit form after question data is available. */}
      {data && (
        <>
          {/* Summarizes how the question is used by published examinations. */}
          <Card className="mb-6">
            <CardHeader>
              <CardTitle>Usage</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {/* Displays the usage count and archived status, when applicable. */}
              <p className="text-muted-foreground">
                Included in {data.question.usage_count} published examination(s).
                {data.question.archived && <Badge className="ml-2">Archived</Badge>}
              </p>

              {/* Lists examinations associated with this question. */}
              {data.used_in.length > 0 && (
                <ul className="flex flex-wrap gap-2">
                  {data.used_in.map((e) => (
                    <li key={e.id}>
                      {/* Navigates to the corresponding examination details page. */}
                      <Link className="text-primary hover:underline" href={`/admin/exams/${e.id}`}>
                        {e.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Renders the question form with the retrieved question as its initial data. */}
          <QuestionForm question={data.question} />
        </>
      )}
    </>
  );
}
