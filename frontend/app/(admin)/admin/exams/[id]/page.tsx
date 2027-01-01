
/*
============================================================================
Examination Details and Management
============================================================================

Purpose:
  Provides administrators with a detailed interface for managing an
  individual examination throughout its lifecycle.

Responsibilities:
  - Retrieve examination details, phase, and attempt count.
  - Display examination configuration and lifecycle status.
  - Edit examination details while using the reusable examination form.
  - Build and manage the paper while the examination is a draft.
  - Preview examination questions and their scoring information.
  - Display the frozen paper snapshot for published examinations.
  - Publish draft examinations and freeze their paper selection.
  - Archive eligible examinations.
  - Release results when manual result visibility is configured.
  - Delete draft examinations.
  - Invalidate related examination queries after successful operations.
  - Navigate to examination results and the examination listing.
  - Display loading and error states.

============================================================================
*/

"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, BarChart3, Megaphone, Rocket, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ExamForm } from "@/components/examination/exam-form";
import { PaperBuilder } from "@/components/examination/paper-builder";
import { PhaseBadge } from "@/components/examination/phase-badge";
import { PageHeader } from "@/components/layout/page-header";
import { DifficultyBadge, QuestionPreview } from "@/components/question-bank/question-preview";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ErrorState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { api, errorMessage } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Exam, Phase, SnapshotQuestion } from "@/types/api";

// Defines the sections available on the examination management page.
type Tab = "details" | "paper" | "preview";

/*
 * Displays the question snapshot associated with an examination.
 *
 * Retrieves the examination preview and displays its questions, marks,
 * difficulty levels, subject names, and total marks.
 */
function ExamPreview({ id }: { id: string }) {
  /*
   * Retrieves the examination's paper preview.
   *
   * The response indicates whether the paper is frozen and includes
   * the question snapshot and its total marks.
   */
  const { data, isLoading } = useQuery({
    queryKey: ["exam-preview", id],
    queryFn: () => api<{ frozen: boolean; total_marks: number; questions: SnapshotQuestion[] }>(`/admin/exams/${id}/preview`),
  });

  // Displays a loading placeholder while the preview is being retrieved.
  if (isLoading) return <Skeleton className="h-64" />;

  // Renders nothing when preview data is unavailable.
  if (!data) return null;

  return (
    <div className="space-y-4">
      {/* Displays question count, total marks, and paper snapshot status. */}
      <p className="text-sm text-muted-foreground">
        {data.questions.length} question(s) · {formatNumber(data.total_marks)} total marks · {data.frozen ? "Frozen snapshot (published)" : "Draft — not yet frozen"}
      </p>

      {/* Renders each question in the examination snapshot. */}
      {data.questions.map((q, i) => (
        <Card key={q.question_id}>
          <CardContent className="pt-5">
            {/* Displays the question number, difficulty, and associated subject. */}
            <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">Q{i + 1}</span>
              <DifficultyBadge value={q.difficulty} /> {q.subject_name}
            </div>

            {/* Displays the question content, options, answer, and scoring details. */}
            <QuestionPreview text={q.text} options={q.options} correctId={q.correct_option_id} marks={q.marks} negativeMarks={q.negative_marks} explanation={q.explanation} />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

/*
 * Implements the examination details and lifecycle management interface.
 *
 * Retrieves the examination, manages section selection and confirmation
 * dialogs, and coordinates editing, paper configuration, publication,
 * archiving, result release, and draft deletion.
 */
function ExamDetail() {
  // Retrieves the examination ID from the dynamic route segment.
  const { id } = useParams<{ id: string }>();

  // Provides navigation after examination management operations.
  const router = useRouter();

  // Provides access to the examination-related query cache.
  const qc = useQueryClient();

  // Reads the requested initial tab from the URL query parameters.
  const params = useSearchParams();

  // Initializes the selected tab from the URL or defaults to examination details.
  const [tab, setTab] = useState<Tab>((params.get("tab") as Tab) || "details");

  // Tracks which lifecycle confirmation dialog is currently open.
  const [confirm, setConfirm] = useState<null | "publish" | "archive" | "delete" | "release">(null);

  /*
   * Retrieves the examination configuration and current lifecycle information.
   *
   * The response includes the examination, its current phase, and
   * the recorded attempt count.
   */
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ["exam", id],
    queryFn: () => api<{ exam: Exam; phase: Phase; attempts_count: number }>(`/admin/exams/${id}`),
  });

  /*
   * Invalidates the examination-related query entries.
   *
   * Refreshes the current examination, examination listing, and paper
   * preview data after successful management operations.
   */
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["exam", id] });
    qc.invalidateQueries({ queryKey: ["exams"] });
    qc.invalidateQueries({ queryKey: ["exam-preview", id] });
  };

  // Displays the examination retrieval error with an option to retry.
  if (error) return <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />;

  // Displays a loading placeholder until examination data is available.
  if (isLoading || !data) return <Skeleton className="h-96" />;

  // Extracts the examination details, lifecycle phase, and attempt count.
  const { exam, phase, attempts_count } = data;

  // Determines whether the examination is currently a draft.
  const isDraft = exam.status === "draft";

  /*
   * Executes an examination management operation.
   *
   * Displays a success notification and invalidates related queries
   * when the operation succeeds. On failure, displays an error
   * notification and rethrows the error.
   */
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
      refresh();
    } catch (e) {
      toast.error(errorMessage(e));
      throw e;
    }
  };

  // Defines the available examination management sections.
  const tabs: { key: Tab; label: string }[] = [
    { key: "details", label: "Details" },
    { key: "paper", label: "Paper" },
    { key: "preview", label: "Preview" },
  ];

  return (
    <>
      {/* Displays examination details and actions allowed by its current status. */}
      <PageHeader
        title={exam.title}
        description={`${exam.duration_minutes} min · ${exam.max_attempts} attempt(s) · pass at ${exam.pass_percentage}% · ${attempts_count} attempt(s) so far`}
        actions={
          <>
            {/* Displays the current examination lifecycle phase. */}
            <PhaseBadge phase={phase} />

            {/* Provides access to results for non-draft examinations. */}
            {!isDraft && (
              <Button variant="secondary" asChild>
                <Link href={`/admin/exams/${exam.id}/results`}>
                  <BarChart3 className="size-4" /> Results
                </Link>
              </Button>
            )}

            {/* Allows manual result release for published examinations when results have not been released. */}
            {exam.status === "published" && exam.result_visibility === "manual" && !exam.results_released && (
              <Button variant="secondary" onClick={() => setConfirm("release")}>
                <Megaphone className="size-4" /> Release results
              </Button>
            )}

            {/* Provides the archive action for non-draft examinations that are not already archived. */}
            {exam.status !== "archived" && !isDraft && (
              <Button variant="secondary" onClick={() => setConfirm("archive")}>
                <Archive className="size-4" /> Archive
              </Button>
            )}

            {/* Provides deletion and publication actions for draft examinations. */}
            {isDraft && (
              <>
                <Button variant="ghost" onClick={() => setConfirm("delete")}>
                  <Trash2 className="size-4" /> Delete
                </Button>
                <Button onClick={() => setConfirm("publish")}>
                  <Rocket className="size-4" /> Publish
                </Button>
              </>
            )}
          </>
        }
      />

      {/* Provides navigation between examination details, paper configuration, and preview. */}
      <div role="tablist" aria-label="Examination sections" className="mb-5 flex gap-1 border-b">
        {tabs.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={cn("-mb-px cursor-pointer border-b-2 px-4 py-2 text-sm font-medium", tab === t.key ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Renders the content associated with the selected examination section. */}
      <div role="tabpanel">
        {/* Displays the editable examination configuration. */}
        {tab === "details" && <ExamForm key={exam.updated_at} exam={exam} submitLabel="Save changes" onSaved={refresh} />}

        {/* Provides draft paper editing or the frozen published paper preview. */}
        {tab === "paper" &&
          (isDraft ? (
            <PaperBuilder exam={exam} onSaved={refresh} />
          ) : (
            <div className="space-y-3">
              {/* Explains that published examination papers retain their frozen snapshot. */}
              <p className="rounded-lg bg-muted px-4 py-3 text-sm text-muted-foreground">The paper is frozen because the examination has been published. Students always see exactly this paper.</p>

              {/* Displays the published examination paper snapshot. */}
              <ExamPreview id={exam.id} />
            </div>
          ))}

        {/* Displays the examination paper preview independently of its lifecycle status. */}
        {tab === "preview" && <ExamPreview id={exam.id} />}
      </div>

      {/* Confirms publication and freezing of the examination paper. */}
      <ConfirmDialog
        open={confirm === "publish"}
        onOpenChange={(o) => !o && setConfirm(null)}
        tone="default"
        title="Publish this examination?"
        description={`${exam.draft_question_ids.length} question(s) will be frozen into an immutable snapshot and students will be able to see it. The paper can no longer be changed afterwards.`}
        confirmLabel="Publish"
        onConfirm={() => act(() => api(`/admin/exams/${id}/publish`, { method: "POST" }), "Examination published")}
      />

      {/* Confirms examination archiving. */}
      <ConfirmDialog
        open={confirm === "archive"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Archive this examination?"
        description="Students will no longer be able to start it. Existing results are kept."
        confirmLabel="Archive"
        onConfirm={() => act(() => api(`/admin/exams/${id}/archive`, { method: "POST" }), "Examination archived")}
      />

      {/* Confirms manual release of examination results to students. */}
      <ConfirmDialog
        open={confirm === "release"}
        onOpenChange={(o) => !o && setConfirm(null)}
        tone="default"
        title="Release results to students?"
        description="Students who submitted will be able to see their scores and answer review."
        confirmLabel="Release"
        onConfirm={() => act(() => api(`/admin/exams/${id}/release-results`, { method: "POST" }), "Results released")}
      />

      {/* Confirms permanent deletion of the draft examination. */}
      <ConfirmDialog
        open={confirm === "delete"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Delete this draft?"
        description="The draft and its paper selection will be removed permanently."
        confirmLabel="Delete"
        onConfirm={async () => {
          // Deletes the draft and refreshes related examination queries.
          await act(() => api(`/admin/exams/${id}`, { method: "DELETE" }), "Draft deleted");

          // Returns to the examination listing after successful deletion.
          router.push("/admin/exams");
        }}
      />
    </>
  );
}

/*
 * Provides the examination details page with a Suspense boundary.
 *
 * The fallback skeleton is displayed while ExamDetail's search parameter
 * dependency is being resolved.
 */
export default function ExamDetailPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <ExamDetail />
    </Suspense>
  );
}
