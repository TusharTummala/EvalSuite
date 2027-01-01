"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Trophy } from "lucide-react";
import { toast } from "sonner";
import { PhaseBadge } from "@/components/examination/phase-badge";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ErrorState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, Td, Th } from "@/components/ui/table";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime, formatDuration, formatNumber } from "@/lib/format";
import type { LeaderRow, StudentExamItem } from "@/types/api";

interface Detail {
  exam: StudentExamItem;
  instructions: string;
  negative_marking: boolean;
  result_visibility: "immediate" | "after_end" | "manual";
  attempts: { id: string; attempt_no: number; status: "in_progress" | "submitted"; started_at: number; submitted_at: number | null }[];
}

export default function StudentExamDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const { data, error, isLoading, refetch } = useQuery({ queryKey: ["student-exam", id], queryFn: () => api<Detail>(`/student/exams/${id}`) });
  const board = useQuery({
    queryKey: ["student-leaderboard", id],
    queryFn: () => api<{ visible: boolean; items: LeaderRow[]; me: LeaderRow | null }>(`/student/exams/${id}/leaderboard`),
    enabled: !!data,
  });

  if (error) return <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton className="h-96" />;
  const { exam } = data;
  const resume = !!exam.active_attempt_id;

  async function start() {
    try {
      const res = await api<{ attempt_id: string }>(`/student/exams/${id}/start`, { method: "POST" });
      router.push(`/exam/${res.attempt_id}`);
    } catch (e) {
      toast.error(errorMessage(e));
      refetch();
      throw e;
    }
  }

  return (
    <>
      <PageHeader title={exam.title} description={exam.description} actions={<PhaseBadge phase={exam.phase} />} />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Instructions</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{data.instructions || "No special instructions."}</p>
              <ul className="mt-4 space-y-1.5 rounded-lg bg-muted p-4 text-sm">
                <li>⏱ You have <strong>{exam.duration_minutes} minutes</strong> once you start. The timer keeps running if you close the page.</li>
                <li>💾 Answers are saved automatically. You can resume if you are disconnected.</li>
                <li>🔁 Attempts allowed: <strong>{exam.max_attempts}</strong> ({exam.attempts_used} used).</li>
                <li>🎯 Pass mark: <strong>{exam.pass_percentage}%</strong>.</li>
                {data.negative_marking && <li className="text-danger">⚠ Wrong answers lose marks. Unanswered questions cost nothing.</li>}
                <li>📊 Results: {data.result_visibility === "immediate" ? "shown right after you submit" : data.result_visibility === "after_end" ? "available after the exam window closes" : "released by your instructor"}.</li>
              </ul>
            </CardContent>
          </Card>

          {board.data?.visible && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Trophy className="size-4 text-warning" /> Leaderboard
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Table>
                  <thead>
                    <tr>
                      <Th>#</Th>
                      <Th>Student</Th>
                      <Th>Score</Th>
                      <Th>Time</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {board.data.items.map((r) => (
                      <tr key={r.student_id} className={r.student_id === board.data?.me?.student_id ? "bg-primary-soft" : undefined}>
                        <Td className="font-semibold tabular-nums">{r.rank}</Td>
                        <Td>{r.name}</Td>
                        <Td className="tabular-nums">{r.percentage}%</Td>
                        <Td className="text-muted-foreground">{formatDuration(r.time_taken_secs)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
                {board.data.me && <p className="mt-3 text-sm text-muted-foreground">Your rank: <strong>#{board.data.me.rank}</strong></p>}
              </CardContent>
            </Card>
          )}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <Card>
            <CardContent className="space-y-3 pt-5 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">Questions</span><span>{exam.question_count}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Total marks</span><span>{formatNumber(exam.total_marks)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Opens</span><span>{formatDateTime(exam.start_at)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Closes</span><span>{formatDateTime(exam.end_at)}</span></div>
              {exam.can_start ? (
                resume ? (
                  <Button className="w-full" asChild>
                    <Link href={`/exam/${exam.active_attempt_id}`}>Resume attempt</Link>
                  </Button>
                ) : (
                  <Button className="w-full" onClick={() => setConfirm(true)}>
                    Start examination
                  </Button>
                )
              ) : (
                <p className="flex items-start gap-2 rounded-lg bg-muted p-3 text-muted-foreground">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {exam.phase === "upcoming" ? "This examination has not opened yet." : exam.phase === "closed" ? "This examination has closed." : "You have used all your attempts."}
                </p>
              )}
            </CardContent>
          </Card>
          {data.attempts.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Your attempts</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="divide-y text-sm">
                  {data.attempts.map((a) => (
                    <li key={a.id} className="flex items-center justify-between py-2">
                      <span>
                        #{a.attempt_no} <span className="text-xs text-muted-foreground">{formatDateTime(a.started_at)}</span>
                      </span>
                      {a.status === "submitted" ? (
                        <Link href={`/student/results/${a.id}`} className="text-primary hover:underline">
                          Result
                        </Link>
                      ) : (
                        <Badge tone="warning">In progress</Badge>
                      )}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </aside>
      </div>

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        tone="default"
        title="Start the examination?"
        description={`Your ${exam.duration_minutes}-minute timer begins immediately and cannot be paused.`}
        confirmLabel="Start now"
        onConfirm={start}
      />
    </>
  );
}
