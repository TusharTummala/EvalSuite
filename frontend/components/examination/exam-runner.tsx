"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Bookmark, BookmarkCheck, CheckCircle2, ChevronLeft, ChevronRight, CloudOff, Eraser, Loader2, Timer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useCountdown } from "@/hooks/use-countdown";
import { ApiError, api, errorMessage } from "@/lib/api";
import { formatClock, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AnswerState, AttemptView } from "@/types/api";

type Sync = "saved" | "saving" | "offline";
type Pending = { selected_option_id: string | null; marked_for_review: boolean };

/**
 * The live examination screen.
 *  - Answers are saved as soon as they change (FR-37); failures are queued and retried (FR-43).
 *  - The countdown follows the server clock and auto-submits at zero (FR-40, FR-42).
 *  - Submitting is idempotent on the server, so retries / double clicks are safe (FR-41).
 */
export function ExamRunner({ attempt }: { attempt: AttemptView }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [answers, setAnswers] = useState<Record<string, AnswerState>>(attempt.answers);
  const [index, setIndex] = useState(0);
  const [sync, setSync] = useState<Sync>("saved");
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const pending = useRef(new Map<string, Pending>());
  const flushing = useRef(false);
  const finished = useRef(false);

  const questions = attempt.questions;
  const current = questions[index];
  const answer = answers[current.question_id];

  const goToResult = useCallback(() => {
    finished.current = true;
    qc.invalidateQueries({ queryKey: ["student-exams"] });
    qc.invalidateQueries({ queryKey: ["student-history"] });
    router.replace(`/student/results/${attempt.id}`);
  }, [attempt.id, qc, router]);

  /** Send queued answers. Stops (and reports "offline") on the first network failure. */
  const flush = useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    try {
      while (pending.current.size > 0) {
        const [qid, value] = Array.from(pending.current.entries())[0];
        try {
          await api(`/student/attempts/${attempt.id}/answers/${qid}`, { method: "PUT", body: value });
          if (pending.current.get(qid) === value) pending.current.delete(qid);
        } catch (e) {
          if (e instanceof ApiError && e.status === 409) {
            // Attempt already submitted (e.g. time ran out while offline).
            pending.current.clear();
            goToResult();
            return;
          }
          if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) {
            pending.current.delete(qid); // will never succeed; don't block the queue
            toast.error(errorMessage(e));
            continue;
          }
          setSync("offline");
          return;
        }
      }
      setSync("saved");
    } finally {
      flushing.current = false;
    }
  }, [attempt.id, goToResult]);

  const save = useCallback(
    (qid: string, patch: Partial<Pending>) => {
      setAnswers((prev) => {
        const old = prev[qid] ?? { selected_option_id: null, marked_for_review: false, updated_at: 0 };
        const next = { ...old, ...patch, updated_at: Date.now() };
        pending.current.set(qid, { selected_option_id: next.selected_option_id, marked_for_review: next.marked_for_review });
        return { ...prev, [qid]: next };
      });
      setSync("saving");
      void flush();
    },
    [flush],
  );

  // Retry while offline / when connectivity returns.
  useEffect(() => {
    const retry = () => void flush();
    const timer = setInterval(() => pending.current.size > 0 && retry(), 4000);
    window.addEventListener("online", retry);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", retry);
    };
  }, [flush]);

  // Warn before leaving while unsaved answers exist.
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (!finished.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, []);

  const submit = useCallback(
    async (auto = false) => {
      if (finished.current) return;
      setSubmitting(true);
      try {
        await flush();
        // A few retries: submit is idempotent on the server.
        let lastError: unknown;
        for (let i = 0; i < (auto ? 6 : 2); i++) {
          try {
            await api(`/student/attempts/${attempt.id}/submit`, { method: "POST" });
            if (auto) toast.info("Time is up — your examination was submitted.");
            goToResult();
            return;
          } catch (e) {
            lastError = e;
            await new Promise((r) => setTimeout(r, 1500));
          }
        }
        toast.error(errorMessage(lastError));
      } finally {
        setSubmitting(false);
      }
    },
    [attempt.id, flush, goToResult],
  );

  const remaining = useCountdown(attempt.deadline_at, attempt.server_time, () => void submit(true));

  // Keyboard navigation (ignored while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowRight") setIndex((i) => Math.min(questions.length - 1, i + 1));
      if (e.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [questions.length]);

  const stats = useMemo(() => {
    let answered = 0;
    let marked = 0;
    for (const q of questions) {
      const a = answers[q.question_id];
      if (a?.selected_option_id) answered++;
      if (a?.marked_for_review) marked++;
    }
    return { answered, marked, unanswered: questions.length - answered };
  }, [answers, questions]);

  const low = remaining <= 300;
  const critical = remaining <= 60;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <h1 className="truncate font-semibold">{attempt.exam_title}</h1>
            <p className="text-xs text-muted-foreground">
              Attempt #{attempt.attempt_no} · {stats.answered}/{questions.length} answered
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span role="status" aria-live="polite" className={cn("flex items-center gap-1.5 text-xs", sync === "offline" ? "text-danger" : "text-muted-foreground")}>
              {sync === "saving" && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
              {sync === "saved" && <CheckCircle2 className="size-3.5 text-success" aria-hidden />}
              {sync === "offline" && <CloudOff className="size-3.5" aria-hidden />}
              {sync === "saved" ? "All answers saved" : sync === "saving" ? "Saving…" : "Offline — retrying"}
            </span>
            <div
              className={cn("flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-lg font-semibold tabular-nums", critical ? "animate-pulse border-danger bg-danger-soft text-danger" : low ? "border-warning bg-warning-soft text-warning" : "bg-muted")}
              aria-label={`Time remaining ${formatClock(remaining)}`}
            >
              <Timer className="size-4" aria-hidden />
              {formatClock(remaining)}
            </div>
            <Button onClick={() => setConfirming(true)} disabled={submitting}>
              Submit
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-6xl flex-1 gap-6 p-4 lg:grid-cols-[1fr_16rem]">
        <main id="main" className="min-w-0">
          <div className="rounded-xl border bg-card p-5 sm:p-7">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">
                Question {index + 1} of {questions.length}
              </span>
              <span>
                {current.subject_name} · {formatNumber(current.marks)} mark(s)
                {current.negative_marks > 0 && <span className="text-danger"> · −{formatNumber(current.negative_marks)} if wrong</span>}
              </span>
            </div>
            <p className="mb-5 whitespace-pre-wrap text-lg leading-relaxed">{current.text}</p>

            <div role="radiogroup" aria-label="Answer options" className="space-y-2.5">
              {current.options.map((o, i) => {
                const selected = answer?.selected_option_id === o.id;
                return (
                  <label
                    key={o.id}
                    className={cn("flex cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-3 transition-colors", selected ? "border-primary bg-primary-soft" : "border-border hover:border-primary/40 hover:bg-muted")}
                  >
                    <input
                      type="radio"
                      name={`q-${current.question_id}`}
                      className="sr-only"
                      checked={selected}
                      onChange={() => save(current.question_id, { selected_option_id: o.id })}
                    />
                    <span className={cn("grid size-7 shrink-0 place-items-center rounded-full border text-sm font-medium", selected ? "border-primary bg-primary text-primary-foreground" : "bg-card")}>
                      {String.fromCharCode(65 + i)}
                    </span>
                    <span className="flex-1">{o.text}</span>
                  </label>
                );
              })}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t pt-4">
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" disabled={!answer?.selected_option_id} onClick={() => save(current.question_id, { selected_option_id: null })}>
                  <Eraser className="size-4" /> Clear answer
                </Button>
                <Button variant={answer?.marked_for_review ? "default" : "secondary"} size="sm" aria-pressed={!!answer?.marked_for_review} onClick={() => save(current.question_id, { marked_for_review: !answer?.marked_for_review })}>
                  {answer?.marked_for_review ? <BookmarkCheck className="size-4" /> : <Bookmark className="size-4" />}
                  {answer?.marked_for_review ? "Marked for review" : "Mark for review"}
                </Button>
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" disabled={index === 0} onClick={() => setIndex(index - 1)}>
                  <ChevronLeft className="size-4" /> Previous
                </Button>
                <Button size="sm" disabled={index === questions.length - 1} onClick={() => setIndex(index + 1)}>
                  Next <ChevronRight className="size-4" />
                </Button>
              </div>
            </div>
          </div>
        </main>

        <aside aria-label="Question navigator" className="lg:sticky lg:top-20 lg:self-start">
          <div className="rounded-xl border bg-card p-4">
            <p className="mb-3 text-sm font-semibold">Questions</p>
            <div className="grid grid-cols-5 gap-2">
              {questions.map((q, i) => {
                const a = answers[q.question_id];
                return (
                  <button
                    key={q.question_id}
                    onClick={() => setIndex(i)}
                    aria-label={`Question ${i + 1}${a?.selected_option_id ? ", answered" : ", not answered"}${a?.marked_for_review ? ", marked for review" : ""}`}
                    aria-current={i === index ? "step" : undefined}
                    className={cn(
                      "relative grid h-9 cursor-pointer place-items-center rounded-lg border text-sm font-medium tabular-nums transition-colors",
                      a?.selected_option_id ? "border-primary bg-primary text-primary-foreground" : "bg-muted hover:bg-border",
                      i === index && "ring-2 ring-primary ring-offset-2",
                    )}
                  >
                    {i + 1}
                    {a?.marked_for_review && <span className="absolute -right-1 -top-1 size-3 rounded-full border-2 border-card bg-warning" aria-hidden />}
                  </button>
                );
              })}
            </div>
            <ul className="mt-4 space-y-1.5 text-xs text-muted-foreground">
              <li className="flex items-center gap-2"><span className="size-3 rounded bg-primary" aria-hidden /> Answered ({stats.answered})</li>
              <li className="flex items-center gap-2"><span className="size-3 rounded bg-muted ring-1 ring-border" aria-hidden /> Not answered ({stats.unanswered})</li>
              <li className="flex items-center gap-2"><span className="size-3 rounded-full bg-warning" aria-hidden /> Marked for review ({stats.marked})</li>
            </ul>
          </div>
        </aside>
      </div>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent title="Submit your examination?" description="You cannot change your answers after submitting.">
          <div className="space-y-3 text-sm">
            <ul className="grid grid-cols-3 gap-2 text-center">
              <li className="rounded-lg bg-success-soft p-3"><p className="text-xl font-semibold text-success">{stats.answered}</p>Answered</li>
              <li className="rounded-lg bg-muted p-3"><p className="text-xl font-semibold">{stats.unanswered}</p>Unanswered</li>
              <li className="rounded-lg bg-warning-soft p-3"><p className="text-xl font-semibold text-warning">{stats.marked}</p>For review</li>
            </ul>
            {(stats.unanswered > 0 || stats.marked > 0) && (
              <p className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-soft p-3 text-warning">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                {stats.unanswered > 0 ? `${stats.unanswered} question(s) are unanswered. ` : ""}
                {stats.marked > 0 ? `${stats.marked} question(s) are marked for review.` : ""}
              </p>
            )}
            {sync === "offline" && <p className="text-danger">You appear to be offline. We&apos;ll keep retrying to save and submit.</p>}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setConfirming(false)}>
                Keep working
              </Button>
              <Button loading={submitting} onClick={() => submit(false)}>
                Submit now
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
