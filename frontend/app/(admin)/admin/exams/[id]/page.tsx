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

type Tab = "details" | "paper" | "preview";

function ExamPreview({ id }: { id: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ["exam-preview", id],
    queryFn: () => api<{ frozen: boolean; total_marks: number; questions: SnapshotQuestion[] }>(`/admin/exams/${id}/preview`),
  });
  if (isLoading) return <Skeleton className="h-64" />;
  if (!data) return null;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {data.questions.length} question(s) · {formatNumber(data.total_marks)} total marks · {data.frozen ? "Frozen snapshot (published)" : "Draft — not yet frozen"}
      </p>
      {data.questions.map((q, i) => (
        <Card key={q.question_id}>
          <CardContent className="pt-5">
            <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">Q{i + 1}</span>
              <DifficultyBadge value={q.difficulty} /> {q.subject_name}
            </div>
            <QuestionPreview text={q.text} options={q.options} correctId={q.correct_option_id} marks={q.marks} negativeMarks={q.negative_marks} explanation={q.explanation} />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function ExamDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const params = useSearchParams();
  const [tab, setTab] = useState<Tab>((params.get("tab") as Tab) || "details");
  const [confirm, setConfirm] = useState<null | "publish" | "archive" | "delete" | "release">(null);

  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ["exam", id],
    queryFn: () => api<{ exam: Exam; phase: Phase; attempts_count: number }>(`/admin/exams/${id}`),
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["exam", id] });
    qc.invalidateQueries({ queryKey: ["exams"] });
    qc.invalidateQueries({ queryKey: ["exam-preview", id] });
  };

  if (error) return <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton className="h-96" />;
  const { exam, phase, attempts_count } = data;
  const isDraft = exam.status === "draft";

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

  const tabs: { key: Tab; label: string }[] = [
    { key: "details", label: "Details" },
    { key: "paper", label: "Paper" },
    { key: "preview", label: "Preview" },
  ];

  return (
    <>
      <PageHeader
        title={exam.title}
        description={`${exam.duration_minutes} min · ${exam.max_attempts} attempt(s) · pass at ${exam.pass_percentage}% · ${attempts_count} attempt(s) so far`}
        actions={
          <>
            <PhaseBadge phase={phase} />
            {!isDraft && (
              <Button variant="secondary" asChild>
                <Link href={`/admin/exams/${exam.id}/results`}>
                  <BarChart3 className="size-4" /> Results
                </Link>
              </Button>
            )}
            {exam.status === "published" && exam.result_visibility === "manual" && !exam.results_released && (
              <Button variant="secondary" onClick={() => setConfirm("release")}>
                <Megaphone className="size-4" /> Release results
              </Button>
            )}
            {exam.status !== "archived" && !isDraft && (
              <Button variant="secondary" onClick={() => setConfirm("archive")}>
                <Archive className="size-4" /> Archive
              </Button>
            )}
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

      <div role="tabpanel">
        {tab === "details" && <ExamForm key={exam.updated_at} exam={exam} submitLabel="Save changes" onSaved={refresh} />}
        {tab === "paper" &&
          (isDraft ? (
            <PaperBuilder exam={exam} onSaved={refresh} />
          ) : (
            <div className="space-y-3">
              <p className="rounded-lg bg-muted px-4 py-3 text-sm text-muted-foreground">The paper is frozen because the examination has been published. Students always see exactly this paper.</p>
              <ExamPreview id={exam.id} />
            </div>
          ))}
        {tab === "preview" && <ExamPreview id={exam.id} />}
      </div>

      <ConfirmDialog
        open={confirm === "publish"}
        onOpenChange={(o) => !o && setConfirm(null)}
        tone="default"
        title="Publish this examination?"
        description={`${exam.draft_question_ids.length} question(s) will be frozen into an immutable snapshot and students will be able to see it. The paper can no longer be changed afterwards.`}
        confirmLabel="Publish"
        onConfirm={() => act(() => api(`/admin/exams/${id}/publish`, { method: "POST" }), "Examination published")}
      />
      <ConfirmDialog
        open={confirm === "archive"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Archive this examination?"
        description="Students will no longer be able to start it. Existing results are kept."
        confirmLabel="Archive"
        onConfirm={() => act(() => api(`/admin/exams/${id}/archive`, { method: "POST" }), "Examination archived")}
      />
      <ConfirmDialog
        open={confirm === "release"}
        onOpenChange={(o) => !o && setConfirm(null)}
        tone="default"
        title="Release results to students?"
        description="Students who submitted will be able to see their scores and answer review."
        confirmLabel="Release"
        onConfirm={() => act(() => api(`/admin/exams/${id}/release-results`, { method: "POST" }), "Results released")}
      />
      <ConfirmDialog
        open={confirm === "delete"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Delete this draft?"
        description="The draft and its paper selection will be removed permanently."
        confirmLabel="Delete"
        onConfirm={async () => {
          await act(() => api(`/admin/exams/${id}`, { method: "DELETE" }), "Draft deleted");
          router.push("/admin/exams");
        }}
      />
    </>
  );
}

export default function ExamDetailPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <ExamDetail />
    </Suspense>
  );
}
