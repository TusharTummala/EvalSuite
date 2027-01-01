
"use client";

/*
============================================================================
Examination Form
============================================================================

Purpose:
  Provides administrators with a form to create or update examinations.

Responsibilities:
  - Validate examination details and scheduling constraints.
  - Initialize form values for new and existing examinations.
  - Configure examination duration, attempts, and passing criteria.
  - Configure result visibility and question randomization.
  - Define examination eligibility for all or selected students.
  - Retrieve and filter student options when required.
  - Submit examination data to the backend.
  - Notify the parent component after a successful save.

============================================================================
*/

import { useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { api, errorMessage } from "@/lib/api";
import { fromLocalInput, toLocalInput } from "@/lib/format";
import type { Exam, ExamInput } from "@/types/api";

/*
============================================================================
Examination Validation Schema
============================================================================
*/

/*
 * Defines the validation rules for examination form data.
 *
 * Validates examination metadata, scheduling, duration, attempt limits,
 * passing percentage, eligibility, result visibility, and randomization.
 *
 * The custom refinement ensures that the examination end timestamp
 * is strictly later than its start timestamp.
 */
const schema = z
  .object({
    title: z.string().trim().min(3, "Enter a title (3+ characters)").max(120),
    description: z.string().max(2000),
    instructions: z.string().max(5000),
    start: z.string().min(1, "Choose a start date"),
    end: z.string().min(1, "Choose an end date"),
    duration_minutes: z.number({ error: "Enter the duration" }).int().min(1, "At least 1 minute").max(720, "At most 720 minutes"),
    max_attempts: z.number({ error: "Enter the attempts" }).int().min(1).max(20),
    pass_percentage: z.number({ error: "Enter the pass mark" }).min(0).max(100),
    eligibility_mode: z.enum(["all", "selected"]),
    student_ids: z.array(z.string()),
    result_visibility: z.enum(["immediate", "after_end", "manual"]),
    shuffle_questions: z.boolean(),
    shuffle_options: z.boolean(),
  })
  .superRefine((v, ctx) => {
    // Rejects schedules where the end time is not later than the start time.
    if (v.start && v.end && fromLocalInput(v.end) <= fromLocalInput(v.start)) {
      ctx.addIssue({ code: "custom", path: ["end"], message: "End must be after the start" });
    }
  });

// Derives the form value type directly from the validation schema.
type Values = z.infer<typeof schema>;

/*
============================================================================
Default Form Values
============================================================================
*/

/*
 * Builds initial form values for creating or editing an examination.
 *
 * Existing examination data is used when available. Otherwise, sensible
 * defaults are supplied, including a rounded future start time and a
 * 24-hour examination availability window.
 */
function defaults(e?: Exam): Values {
  // Uses the existing start time or selects the next 15-minute boundary
  // at least one hour ahead of the current time.
  const start = e?.start_at ?? Math.ceil((Date.now() + 3_600_000) / 900_000) * 900_000;

  return {
    title: e?.title ?? "",
    description: e?.description ?? "",
    instructions: e?.instructions ?? "Read every question carefully. Your answers are saved automatically. The exam submits itself when the timer ends.",
    // Converts examination timestamps into local datetime input values.
    start: toLocalInput(start),
    end: toLocalInput(e?.end_at ?? start + 24 * 3_600_000),
    duration_minutes: e?.duration_minutes ?? 60,
    max_attempts: e?.max_attempts ?? 1,
    pass_percentage: e?.pass_percentage ?? 40,
    // Restores the existing eligibility configuration when editing.
    eligibility_mode: e?.eligibility.mode ?? "all",
    student_ids: e?.eligibility.student_ids ?? [],
    result_visibility: e?.result_visibility ?? "immediate",
    shuffle_questions: e?.shuffle_questions ?? true,
    shuffle_options: e?.shuffle_options ?? true,
  };
}

/*
============================================================================
Examination Form Component
============================================================================
*/

/*
 * Renders the examination creation and editing form.
 *
 * Accepts an optional existing examination, a callback invoked after
 * a successful save, and a configurable submit button label.
 */
export function ExamForm({ exam, onSaved, submitLabel }: { exam?: Exam; onSaved: (e: Exam) => void; submitLabel: string }) {
  // Stores the search text used to filter the available student list.
  const [studentSearch, setStudentSearch] = useState("");

  // Initializes form registration, validation, submission, and field watching.
  const {
    register,
    control,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: defaults(exam) });

  // Watches the eligibility mode to determine whether student selection is needed.
  const mode = watch("eligibility_mode");

  // Identifies existing examinations that are no longer in draft status.
  const published = exam && exam.status !== "draft";

  /*
   * Retrieves student options for examination eligibility selection.
   *
   * The query is enabled only when the selected-student eligibility mode
   * is active. Results are cached under the student-options query key.
   */
  const { data: students } = useQuery({
    queryKey: ["student-options"],
    queryFn: async () => (await api<{ items: { id: string; name: string; email: string }[] }>("/admin/students/options")).items,
    enabled: mode === "selected",
  });

  /*
   * Converts validated form values into the examination API payload.
   *
   * Converts local date input values into timestamps and includes
   * student IDs only when selected-student eligibility is configured.
   */
  async function onSubmit(v: Values) {
    const body: ExamInput = {
      title: v.title,
      description: v.description,
      instructions: v.instructions,
      start_at: fromLocalInput(v.start),
      end_at: fromLocalInput(v.end),
      duration_minutes: v.duration_minutes,
      max_attempts: v.max_attempts,
      pass_percentage: v.pass_percentage,
      eligibility: { mode: v.eligibility_mode, student_ids: v.eligibility_mode === "selected" ? v.student_ids : [] },
      result_visibility: v.result_visibility,
      shuffle_questions: v.shuffle_questions,
      shuffle_options: v.shuffle_options,
    };

    try {
      // Updates an existing examination or creates a new one.
      const saved = exam ? await api<Exam>(`/admin/exams/${exam.id}`, { method: "PUT", body }) : await api<Exam>("/admin/exams", { method: "POST", body });

      toast.success("Examination saved");

      // Passes the saved examination to the parent component.
      onSaved(saved);
    } catch (e) {
      // Displays the API or network error encountered during submission.
      toast.error(errorMessage(e));
    }
  }

  // Filters the available students by matching their combined name and email.
  const filtered = students?.filter((s) => (s.name + s.email).toLowerCase().includes(studentSearch.toLowerCase())) ?? [];

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
      {/* Displays a warning when editing an examination that is not a draft. */}
      {published && (
        <p className="rounded-lg border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
          This examination is {exam.status}. The paper is frozen, and some settings are locked once students have started attempts.
        </p>
      )}

      {/* Examination title, description, and student instructions. */}
      <Card>
        <CardHeader>
          <CardTitle>Basics</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Field label="Title" htmlFor="title" error={errors.title?.message}>
            <Input id="title" aria-invalid={!!errors.title} {...register("title")} />
          </Field>
          <Field label="Description" htmlFor="description">
            <Textarea id="description" rows={2} {...register("description")} />
          </Field>
          <Field label="Instructions for students" htmlFor="instructions">
            <Textarea id="instructions" rows={4} {...register("instructions")} />
          </Field>
        </CardContent>
      </Card>

      {/* Examination availability, timing, scoring, and behavior settings. */}
      <Card>
        <CardHeader>
          <CardTitle>Schedule & rules</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label="Opens" htmlFor="start" error={errors.start?.message}>
            <Input id="start" type="datetime-local" {...register("start")} />
          </Field>
          <Field label="Closes" htmlFor="end" error={errors.end?.message}>
            <Input id="end" type="datetime-local" {...register("end")} />
          </Field>
          <Field label="Duration (minutes)" htmlFor="duration" error={errors.duration_minutes?.message} hint="Each student's timer starts when they begin.">
            <Input id="duration" type="number" min={1} {...register("duration_minutes", { valueAsNumber: true })} />
          </Field>
          <Field label="Maximum attempts" htmlFor="attempts" error={errors.max_attempts?.message}>
            <Input id="attempts" type="number" min={1} {...register("max_attempts", { valueAsNumber: true })} />
          </Field>
          <Field label="Pass mark (%)" htmlFor="pass" error={errors.pass_percentage?.message}>
            <Input id="pass" type="number" min={0} max={100} step="0.5" {...register("pass_percentage", { valueAsNumber: true })} />
          </Field>
          <Field label="Result visibility" htmlFor="visibility">
            <Select id="visibility" {...register("result_visibility")}>
              <option value="immediate">Immediately after submission</option>
              <option value="after_end">After the examination closes</option>
              <option value="manual">When I release them</option>
            </Select>
          </Field>

          {/* Controls whether examination questions are displayed in random order. */}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-[var(--primary)]" {...register("shuffle_questions")} /> Randomise question order
          </label>

          {/* Controls whether answer options are displayed in random order. */}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-[var(--primary)]" {...register("shuffle_options")} /> Randomise answer options
          </label>
        </CardContent>
      </Card>

      {/* Examination access configuration. */}
      <Card>
        <CardHeader>
          <CardTitle>Eligibility</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Field label="Who can take this examination?" htmlFor="eligibility">
            <Select id="eligibility" {...register("eligibility_mode")}>
              <option value="all">All registered students</option>
              <option value="selected">Selected students only</option>
            </Select>
          </Field>

          {/* Displays the student selection interface only in selected mode. */}
          {mode === "selected" && (
            <Controller
              control={control}
              name="student_ids"
              render={({ field }) => (
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">
                    Students <span className="text-muted-foreground">({field.value.length} selected)</span>
                  </legend>

                  {/* Filters the available student options by name or email. */}
                  <Input aria-label="Search students" placeholder="Search students…" value={studentSearch} onChange={(e) => setStudentSearch(e.target.value)} />

                  {/* Displays selectable students and their current selection state. */}
                  <div className="max-h-56 space-y-1 overflow-auto rounded-lg border p-2">
                    {filtered.map((s) => (
                      <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-muted">
                        <input
                          type="checkbox"
                          className="size-4 accent-[var(--primary)]"
                          checked={field.value.includes(s.id)}
                          // Adds or removes the selected student's ID from the form value.
                          onChange={(e) => field.onChange(e.target.checked ? [...field.value, s.id] : field.value.filter((x) => x !== s.id))}
                        />
                        {s.name} <span className="text-muted-foreground">{s.email}</span>
                      </label>
                    ))}

                    {/* Displays a message when the current search has no matches. */}
                    {filtered.length === 0 && <p className="p-2 text-sm text-muted-foreground">No students found.</p>}
                  </div>
                </fieldset>
              )}
            />
          )}
        </CardContent>
      </Card>

      {/* Submits the validated examination data to the backend. */}
      <Button type="submit" loading={isSubmitting}>
        {submitLabel}
      </Button>
    </form>
  );
}
