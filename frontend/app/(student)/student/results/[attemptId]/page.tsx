"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, MinusCircle, XCircle } from "lucide-react";
import { StatCard } from "@/components/dashboard/stat-card";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime, formatDuration, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ResultView } from "@/types/api";

export default function ResultPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const { data, error, isLoading, refetch } = useQuery({ queryKey: ["result", attemptId], queryFn: () => api<ResultView>(`/student/attempts/${attemptId}/result`) });

  if (error) return <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton className="h-96" />;
  const s = data.summary;

  return (
    <>
      <PageHeader
        title={data.exam_title}
        description={`Attempt #${data.attempt_no} · submitted ${formatDateTime(data.submitted_at)}${data.submit_reason === "timeout" ? " (auto-submitted when time ran out)" : ""}`}
        actions={
          <Button variant="secondary" asChild>
            <Link href={`/student/exams/${data.exam_id}`}>Examination page</Link>
          </Button>
        }
      />

      {!data.visible || !s ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <CheckCircle2 className="size-10 text-success" aria-hidden />
            <p className="text-lg font-semibold">Your answers have been submitted</p>
            <p className="max-w-md text-sm text-muted-foreground">{data.message}</p>
            <p className="text-xs text-muted-foreground">Time taken: {formatDuration(data.time_taken_secs)}</p>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card className={cn("mb-6 border-2", s.passed ? "border-success/40" : "border-danger/40")}>
            <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-5">
              <div>
                <Badge tone={s.passed ? "success" : "danger"} className="mb-2 text-sm">
                  {s.passed ? "Passed" : "Not passed"}
                </Badge>
                <p className="text-4xl font-semibold tabular-nums">
                  {formatNumber(s.score)} <span className="text-xl text-muted-foreground">/ {formatNumber(s.total_marks)}</span>
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {s.percentage}% · pass mark {s.pass_percentage}%
                </p>
              </div>
              <div className="w-full max-w-xs">
                <Progress value={s.percentage} tone={s.passed ? "success" : "danger"} label="Score" />
              </div>
            </CardContent>
          </Card>

          <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Correct" value={s.correct} icon={<CheckCircle2 className="size-5 text-success" />} />
            <StatCard label="Incorrect" value={s.incorrect} icon={<XCircle className="size-5 text-danger" />} />
            <StatCard label="Unanswered" value={s.unanswered} icon={<MinusCircle className="size-5 text-muted-foreground" />} />
            <StatCard label="Time taken" value={formatDuration(data.time_taken_secs)} icon={<Clock className="size-5" />} />
          </div>

          {s.subject_stats.length > 1 && (
            <Card className="mb-6">
              <CardHeader>
                <CardTitle>By subject</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {s.subject_stats.map((st) => {
                  const total = st.correct + st.incorrect + st.unanswered;
                  const pct = total ? (st.correct / total) * 100 : 0;
                  return (
                    <div key={st.subject_id}>
                      <div className="mb-1 flex justify-between text-sm">
                        <span>{st.subject_name}</span>
                        <span className="tabular-nums text-muted-foreground">
                          {st.correct}/{total} correct · {formatNumber(st.marks_obtained)}/{formatNumber(st.marks_total)} marks
                        </span>
                      </div>
                      <Progress value={pct} tone={pct >= 60 ? "success" : pct >= 35 ? "warning" : "danger"} label={`${st.subject_name} accuracy`} />
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}

          <h2 className="mb-3 text-lg font-semibold">Answer review</h2>
          <ol className="space-y-4">
            {data.review?.map((r, i) => (
              <li key={r.question_id}>
                <Card>
                  <CardContent className="space-y-3 pt-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold">Question {i + 1}</span>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-muted-foreground">{r.subject_name}</span>
                        <Badge tone={r.outcome === "correct" ? "success" : r.outcome === "incorrect" ? "danger" : "neutral"}>
                          {r.outcome === "correct" ? "Correct" : r.outcome === "incorrect" ? "Incorrect" : "Unanswered"} · {r.marks_awarded > 0 ? "+" : ""}
                          {formatNumber(r.marks_awarded)}
                        </Badge>
                      </div>
                    </div>
                    <p className="whitespace-pre-wrap font-medium">{r.text}</p>
                    <ul className="space-y-2">
                      {r.options.map((o, oi) => {
                        const isCorrect = o.id === r.correct_option_id;
                        const isChosen = o.id === r.selected_option_id;
                        return (
                          <li
                            key={o.id}
                            className={cn("flex items-center gap-3 rounded-lg border px-3 py-2 text-sm", isCorrect && "border-success bg-success-soft", isChosen && !isCorrect && "border-danger bg-danger-soft")}
                          >
                            <span className="grid size-6 place-items-center rounded-full border bg-card text-xs font-medium">{String.fromCharCode(65 + oi)}</span>
                            <span className="flex-1">{o.text}</span>
                            {isChosen && <span className="text-xs font-medium">Your answer</span>}
                            {isCorrect && <CheckCircle2 className="size-4 text-success" aria-label="Correct answer" />}
                            {isChosen && !isCorrect && <XCircle className="size-4 text-danger" aria-label="Incorrect" />}
                          </li>
                        );
                      })}
                    </ul>
                    {r.explanation && <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">{r.explanation}</p>}
                  </CardContent>
                </Card>
              </li>
            ))}
          </ol>
        </>
      )}
    </>
  );
}
