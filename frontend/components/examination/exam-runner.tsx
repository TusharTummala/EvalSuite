
"use client";

/*
============================================================================
Examination Runner
============================================================================

Purpose:
  Provides the live examination interface for students attempting
  a scheduled examination.

Responsibilities:
  - Display examination questions and answer options.
  - Maintain the student's current answers and review markers.
  - Save answer changes automatically through the backend.
  - Queue failed answer updates and retry synchronization.
  - Display synchronization and connectivity status.
  - Maintain a countdown based on the server-provided deadline.
  - Automatically submit the examination when time expires.
  - Support question navigation through buttons and keyboard shortcuts.
  - Display examination progress and answer statistics.
  - Confirm manual submission before completing an attempt.
  - Navigate to the examination result after successful submission.

Requirements:
  - FR-37: Automatic answer saving.
  - FR-40: Examination countdown and automatic submission.
  - FR-41: Safe examination submission retries.
  - FR-42: Automatic submission when time expires.
  - FR-43: Retry failed answer synchronization.

============================================================================
*/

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

/*
============================================================================
Synchronization Types
============================================================================
*/

// Represents the current answer synchronization status.
type Sync = "saved" | "saving" | "offline";

// Represents an answer update waiting to be synchronized with the backend.
type Pending = { selected_option_id: string | null; marked_for_review: boolean };

/*
============================================================================
Examination Runner Component
============================================================================
*/

/*
 * Renders the live examination screen.
 *
 * Answers are updated locally and queued for automatic backend
 * synchronization. Failed updates are retried, while the countdown
 * triggers automatic submission when the examination deadline expires.
 *
 * Submission is retried because the backend endpoint is designed
 * to handle repeated submission requests idempotently.
 */
export function ExamRunner({ attempt }: { attempt: AttemptView }) {
  // Provides navigation to the examination result page.
  const router = useRouter();

  // Provides access to the React Query cache.
  const qc = useQueryClient();

  // Stores the current answers, initialized from the attempt data.
  const [answers, setAnswers] = useState<Record<string, AnswerState>>(attempt.answers);

  // Tracks the index of the currently displayed question.
  const [index, setIndex] = useState(0);

  // Tracks whether answers are saved, currently saving, or offline.
  const [sync, setSync] = useState<Sync>("saved");

  // Controls the manual submission confirmation dialog.
  const [confirming, setConfirming] = useState(false);

  // Tracks whether an examination submission request is in progress.
  const [submitting, setSubmitting] = useState(false);

  // Holds answer updates that have not yet been synchronized.
  const pending = useRef(new Map<string, Pending>());

  // Prevents multiple answer synchronization operations from running concurrently.
  const flushing = useRef(false);

  // Tracks whether the current attempt has already been marked as finished.
  const finished = useRef(false);

  // Retrieves the examination questions and the currently selected question.
  const questions = attempt.questions;
  const current = questions[index];
  const answer = answers[current.question_id];

  /*
   * Handles navigation after successful examination submission.
   *
   * Marks the attempt as finished, invalidates examination and history
   * queries, and replaces the current route with the result page.
   */
  const goToResult = useCallback(() => {
    finished.current = true;

    // Refreshes cached student examination information.
    qc.invalidateQueries({ queryKey: ["student-exams"] });

    // Refreshes cached examination history.
    qc.invalidateQueries({ queryKey: ["student-history"] });

    // Navigates to the result page without retaining the runner route.
    router.replace(`/student/results/${attempt.id}`);
  }, [attempt.id, qc, router]);

  /*
   * Synchronizes queued answer updates with the backend.
   *
   * Processes pending updates sequentially. Stops when a retryable
   * network or server failure occurs and marks synchronization offline.
   *
   * A conflict response indicates that the attempt has already been
   * submitted, so pending updates are discarded and the result page
   * is opened. Other client errors, except HTTP 429, are removed
   * from the queue because the current update will not be retried.
   */
  const flush = useCallback(async () => {
    // Prevents overlapping synchronization loops.
    if (flushing.current) return;
    flushing.current = true;

    try {
      // Continues until every queued update has been processed.
      while (pending.current.size > 0) {
        // Retrieves the next pending answer update.
        const [qid, value] = Array.from(pending.current.entries())[0];

        try {
          // Persists the answer update for the specified question.
          await api(`/student/attempts/${attempt.id}/answers/${qid}`, { method: "PUT", body: value });

          // Removes the update only if it has not been replaced by a newer value.
          if (pending.current.get(qid) === value) pending.current.delete(qid);
        } catch (e) {
          if (e instanceof ApiError && e.status === 409) {
            // The attempt was already submitted, for example after its deadline.
            pending.current.clear();
            goToResult();
            return;
          }

          if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) {
            // Discards non-retryable client errors so they do not block the queue.
            pending.current.delete(qid);
            toast.error(errorMessage(e));
            continue;
          }

          // Retains the pending update for a later synchronization attempt.
          setSync("offline");
          return;
        }
      }

      // Marks synchronization complete when the queue becomes empty.
      setSync("saved");
    } finally {
      // Allows a subsequent synchronization operation to start.
      flushing.current = false;
    }
  }, [attempt.id, goToResult]);

  /*
   * Updates an answer locally and queues it for backend synchronization.
   *
   * Applies the supplied answer changes, updates the local timestamp,
   * stores the latest answer state in the pending queue, and initiates
   * synchronization without blocking the UI.
   */
  const save = useCallback(
    (qid: string, patch: Partial<Pending>) => {
      setAnswers((prev) => {
        // Uses the existing answer or initializes an unanswered question.
        const old = prev[qid] ?? { selected_option_id: null, marked_for_review: false, updated_at: 0 };

        // Applies the requested changes and records the local update time.
        const next = { ...old, ...patch, updated_at: Date.now() };

        // Replaces any older pending update for the same question.
        pending.current.set(qid, { selected_option_id: next.selected_option_id, marked_for_review: next.marked_for_review });

        return { ...prev, [qid]: next };
      });

      // Indicates that answer synchronization is in progress.
      setSync("saving");

      // Starts synchronization without awaiting its completion.
      void flush();
    },
    [flush],
  );

  /*
   * Registers automatic answer synchronization retries.
   *
   * Retries pending updates every four seconds and when the browser
   * reports that network connectivity has returned.
   */
  useEffect(() => {
    const retry = () => void flush();

    // Periodically retries synchronization when updates remain pending.
    const timer = setInterval(() => pending.current.size > 0 && retry(), 4000);

    // Attempts synchronization immediately when connectivity returns.
    window.addEventListener("online", retry);

    return () => {
      clearInterval(timer);
      window.removeEventListener("online", retry);
    };
  }, [flush]);

  /*
   * Warns the browser before the user leaves the examination page.
   *
   * Prevents the default before-unload behavior while the attempt has
   * not been marked as finished.
   */
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (!finished.current) e.preventDefault();
    };

    window.addEventListener("beforeunload", handler);

    return () => window.removeEventListener("beforeunload", handler);
  }, []);

  /*
   * Submits the examination to the backend.
   *
   * Flushes pending answer updates before submission, then retries
   * the submission request. Automatic submission allows six attempts,
   * while manual submission allows two attempts.
   *
   * Successful submission navigates to the result page. Failed
   * attempts display an error notification after retries are exhausted.
   */
  const submit = useCallback(
    async (auto = false) => {
      // Avoids another submission after the attempt has been completed.
      if (finished.current) return;

      setSubmitting(true);

      try {
        // Attempts to synchronize pending answers before submission.
        await flush();

        // Stores the most recent submission error for final reporting.
        let lastError: unknown;

        // Uses more retries for automatic submission than manual submission.
        for (let i = 0; i < (auto ? 6 : 2); i++) {
          try {
            // Requests examination submission from the backend.
            await api(`/student/attempts/${attempt.id}/submit`, { method: "POST" });

            // Notifies the student when the timer triggers submission.
            if (auto) toast.info("Time is up — your examination was submitted.");

            // Navigates to the result page after successful submission.
            goToResult();
            return;
          } catch (e) {
            lastError = e;

            // Waits before attempting the next submission request.
            await new Promise((r) => setTimeout(r, 1500));
          }
        }

        // Reports the final submission error after all retries fail.
        toast.error(errorMessage(lastError));
      } finally {
        // Clears the submission loading state.
        setSubmitting(false);
      }
    },
    [attempt.id, flush, goToResult],
  );

  // Calculates the remaining time using the server-provided deadline and clock.
  // Automatically submits the attempt when the countdown reaches zero.
  const remaining = useCountdown(attempt.deadline_at, attempt.server_time, () => void submit(true));

  /*
   * Registers keyboard shortcuts for question navigation.
   *
   * ArrowRight moves to the next question and ArrowLeft moves to the
   * previous question. Navigation shortcuts are ignored while focus
   * is inside an input, textarea, or select element.
   */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Retrieves the tag name of the currently focused element.
      const tag = (e.target as HTMLElement).tagName;

      // Preserves normal keyboard behavior while entering form values.
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      // Moves forward without exceeding the final question.
      if (e.key === "ArrowRight") setIndex((i) => Math.min(questions.length - 1, i + 1));

      // Moves backward without going below the first question.
      if (e.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
    };

    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, [questions.length]);

  /*
   * Calculates examination progress statistics.
   *
   * Counts questions with selected answers and questions marked
   * for review. Unanswered questions are calculated from the total
   * question count minus the answered count.
   */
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

  // Determines whether the remaining time is within the warning thresholds.
  const low = remaining <= 300;
  const critical = remaining <= 60;

  return (
    <div className="flex min-h-screen flex-col">
      {/* Sticky examination header containing progress, synchronization, and timer. */}
      <header className="sticky top-0 z-30 border-b bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            {/* Displays the examination title and current attempt progress. */}
            <h1 className="truncate font-semibold">{attempt.exam_title}</h1>
            <p className="text-xs text-muted-foreground">
              Attempt #{attempt.attempt_no} · {stats.answered}/{questions.length} answered
            </p>
          </div>

          <div className="flex items-center gap-3">
            {/* Displays the current answer synchronization state. */}
            <span role="status" aria-live="polite" className={cn("flex items-center gap-1.5 text-xs", sync === "offline" ? "text-danger" : "text-muted-foreground")}>
              {sync === "saving" && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
              {sync === "saved" && <CheckCircle2 className="size-3.5 text-success" aria-hidden />}
              {sync === "offline" && <CloudOff className="size-3.5" aria-hidden />}
              {sync === "saved" ? "All answers saved" : sync === "saving" ? "Saving…" : "Offline — retrying"}
            </span>

            {/* Displays the remaining examination time with warning styling. */}
            <div
              className={cn("flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-lg font-semibold tabular-nums", critical ? "animate-pulse border-danger bg-danger-soft text-danger" : low ? "border-warning bg-warning-soft text-warning" : "bg-muted")}
              aria-label={`Time remaining ${formatClock(remaining)}`}
            >
              <Timer className="size-4" aria-hidden />
              {formatClock(remaining)}
            </div>

            {/* Opens the manual examination submission confirmation dialog. */}
            <Button onClick={() => setConfirming(true)} disabled={submitting}>
              Submit
            </Button>
          </div>
        </div>
      </header>

      {/* Main examination content and question navigation layout. */}
      <div className="mx-auto grid w-full max-w-6xl flex-1 gap-6 p-4 lg:grid-cols-[1fr_16rem]">
        <main id="main" className="min-w-0">
          <div className="rounded-xl border bg-card p-5 sm:p-7">
            {/* Displays the current question number, subject, and marks. */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">
                Question {index + 1} of {questions.length}
              </span>
              <span>
                {current.subject_name} · {formatNumber(current.marks)} mark(s)}
                {current.negative_marks > 0 && <span className="text-danger"> · −{formatNumber(current.negative_marks)} if wrong</span>}
              </span>
            </div>

            {/* Displays the question text while preserving its whitespace. */}
            <p className="mb-5 whitespace-pre-wrap text-lg leading-relaxed">{current.text}</p>

            {/* Renders the available answer options as a radio group. */}
            <div role="radiogroup" aria-label="Answer options" className="space-y-2.5">
              {current.options.map((o, i) => {
                // Determines whether the current option is selected.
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
                      // Saves the selected option for the current question.
                      onChange={() => save(current.question_id, { selected_option_id: o.id })}
                    />
                    {/* Displays the option's alphabetical identifier. */}
                    <span className={cn("grid size-7 shrink-0 place-items-center rounded-full border text-sm font-medium", selected ? "border-primary bg-primary text-primary-foreground" : "bg-card")}>
                      {String.fromCharCode(65 + i)}
                    </span>
                    <span className="flex-1">{o.text}</span>
                  </label>
                );
              })}
            </div>

            {/* Answer controls and previous/next question navigation. */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t pt-4">
              <div className="flex gap-2">
                {/* Clears the selected answer for the current question. */}
                <Button variant="secondary" size="sm" disabled={!answer?.selected_option_id} onClick={() => save(current.question_id, { selected_option_id: null })}>
                  <Eraser className="size-4" /> Clear answer
                </Button>

                {/* Toggles the current question's review marker. */}
                <Button variant={answer?.marked_for_review ? "default" : "secondary"} size="sm" aria-pressed={!!answer?.marked_for_review} onClick={() => save(current.question_id, { marked_for_review: !answer?.marked_for_review })}>
                  {answer?.marked_for_review ? <BookmarkCheck className="size-4" /> : <Bookmark className="size-4" />}
                  {answer?.marked_for_review ? "Marked for review" : "Mark for review"}
                </Button>
              </div>

              <div className="flex gap-2">
                {/* Navigates to the previous question when available. */}
                <Button variant="secondary" size="sm" disabled={index === 0} onClick={() => setIndex(index - 1)}>
                  <ChevronLeft className="size-4" /> Previous
                </Button>

                {/* Navigates to the next question when available. */}
                <Button size="sm" disabled={index === questions.length - 1} onClick={() => setIndex(index + 1)}>
                  Next <ChevronRight className="size-4" />
                </Button>
              </div>
            </div>
          </div>
        </main>

        {/* Question navigator and examination progress summary. */}
        <aside aria-label="Question navigator" className="lg:sticky lg:top-20 lg:self-start">
          <div className="rounded-xl border bg-card p-4">
            <p className="mb-3 text-sm font-semibold">Questions</p>

            {/* Provides direct navigation to every examination question. */}
            <div className="grid grid-cols-5 gap-2">
              {questions.map((q, i) => {
                // Retrieves the current answer state for this question.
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

                    {/* Displays a marker when the question is flagged for review. */}
                    {a?.marked_for_review && <span className="absolute -right-1 -top-1 size-3 rounded-full border-2 border-card bg-warning" aria-hidden />}
                  </button>
                );
              })}
            </div>

            {/* Displays the examination progress legend and question counts. */}
            <ul className="mt-4 space-y-1.5 text-xs text-muted-foreground">
              <li className="flex items-center gap-2"><span className="size-3 rounded bg-primary" aria-hidden /> Answered ({stats.answered})</li>
              <li className="flex items-center gap-2"><span className="size-3 rounded bg-muted ring-1 ring-border" aria-hidden /> Not answered ({stats.unanswered})</li>
              <li className="flex items-center gap-2"><span className="size-3 rounded-full bg-warning" aria-hidden /> Marked for review ({stats.marked})</li>
            </ul>
          </div>
        </aside>
      </div>

      {/* Manual examination submission confirmation dialog. */}
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent title="Submit your examination?" description="You cannot change your answers after submitting.">
          <div className="space-y-3 text-sm">
            {/* Summarizes answered, unanswered, and review-marked questions. */}
            <ul className="grid grid-cols-3 gap-2 text-center">
              <li className="rounded-lg bg-success-soft p-3"><p className="text-xl font-semibold text-success">{stats.answered}</p>Answered</li>
              <li className="rounded-lg bg-muted p-3"><p className="text-xl font-semibold">{stats.unanswered}</p>Unanswered</li>
              <li className="rounded-lg bg-warning-soft p-3"><p className="text-xl font-semibold text-warning">{stats.marked}</p>For review</li>
            </ul>

            {/* Warns the student when unanswered or review-marked questions remain. */}
            {(stats.unanswered > 0 || stats.marked > 0) && (
              <p className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-soft p-3 text-warning">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                {stats.unanswered > 0 ? `${stats.unanswered} question(s) are unanswered. ` : ""}
                {stats.marked > 0 ? `${stats.marked} question(s) are marked for review.` : ""}
              </p>
            )}

            {/* Displays a connectivity warning when answer synchronization is offline. */}
            {sync === "offline" && <p className="text-danger">You appear to be offline. We&apos;ll keep retrying to save and submit.</p>}

            <div className="flex justify-end gap-2 pt-2">
              {/* Closes the dialog without submitting the examination. */}
              <Button variant="secondary" onClick={() => setConfirming(false)}>
                Keep working
              </Button>

              {/* Initiates manual examination submission. */}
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
