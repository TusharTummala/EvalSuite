
"use client";

/*
============================================================================
Question Form Component
============================================================================

Purpose:
  Provides the administrative form for creating and editing examination
  questions.

Responsibilities:
  - Validates question data using Zod and React Hook Form.
  - Supports multiple-choice and true/false question types.
  - Manages dynamic answer options and correct-answer selection.
  - Loads subjects and categories for question classification.
  - Configures difficulty and marking values.
  - Creates or updates questions through the administration API.
  - Displays a live preview of the question.

============================================================================
*/

import { useRouter } from "next/navigation";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { QuestionPreview } from "./question-preview";
import { useCategories, useSubjects } from "@/hooks/use-taxonomy";
import { api, errorMessage } from "@/lib/api";
import type { Question, QuestionInput } from "@/types/api";

// Defines the validation rules for question creation and editing.
const schema = z
  .object({
    kind: z.enum(["mcq", "true_false"]),
    text: z.string().trim().min(3, "Enter the question text").max(2000),
    options: z.array(z.object({ text: z.string().trim().max(500) })).max(6),
    correct_index: z.number().int().min(0),
    correct_answer: z.enum(["true", "false"]),
    explanation: z.string().max(2000),
    subject_id: z.string().min(1, "Choose a subject"),
    category_id: z.string(),
    difficulty: z.enum(["easy", "medium", "hard"]),
    marks: z.number({ error: "Enter the marks" }).gt(0, "Marks must be above 0").max(100),
    negative_marks: z.number({ error: "Enter a number" }).min(0, "Cannot be negative"),
  })
  // Applies validation rules that depend on multiple question fields.
  .superRefine((v, ctx) => {
    if (v.negative_marks > v.marks) ctx.addIssue({ code: "custom", path: ["negative_marks"], message: "Cannot exceed the marks" });
    if (v.kind === "mcq") {
      if (v.options.length < 2) ctx.addIssue({ code: "custom", path: ["options"], message: "Add at least 2 options" });
      v.options.forEach((o, i) => {
        if (!o.text) ctx.addIssue({ code: "custom", path: ["options", i, "text"], message: "Option cannot be empty" });
      });
      // Compares normalized option text to reject duplicate choices.
      const texts = v.options.map((o) => o.text.toLowerCase());
      if (new Set(texts).size !== texts.length) ctx.addIssue({ code: "custom", path: ["options"], message: "Options must be distinct" });
      if (v.correct_index >= v.options.length) ctx.addIssue({ code: "custom", path: ["correct_index"], message: "Select the correct option" });
    }
  });

// Derives the form value type directly from the validation schema.
type Values = z.infer<typeof schema>;

/*
 * Builds initial form values for either a new question or an existing one.
 * Existing MCQ options are copied without their identifiers because the
 * form manages option entries independently.
 */
function defaults(q?: Question): Values {
  if (!q)
    return {
      kind: "mcq",
      text: "",
      options: [{ text: "" }, { text: "" }, { text: "" }, { text: "" }],
      correct_index: 0,
      correct_answer: "true",
      explanation: "",
      subject_id: "",
      category_id: "",
      difficulty: "medium",
      marks: 1,
      negative_marks: 0,
    };
  return {
    kind: q.kind,
    text: q.text,
    options: q.kind === "mcq" ? q.options.map((o) => ({ text: o.text })) : [{ text: "" }, { text: "" }],
    correct_index: Math.max(0, q.options.findIndex((o) => o.id === q.correct_option_id)),
    correct_answer: q.correct_option_id === "false" ? "false" : "true",
    explanation: q.explanation,
    subject_id: q.subject_id,
    category_id: q.category_id ?? "",
    difficulty: q.difficulty,
    marks: q.marks,
    negative_marks: q.negative_marks,
  };
}

/*
 * Renders the question creation and editing form.
 *
 * Loads taxonomy data, manages form state and validation, submits question
 * data to the backend, and keeps the preview synchronized with form values.
 */
export function QuestionForm({ question }: { question?: Question }) {
  const router = useRouter();
  const qc = useQueryClient();

  // Loads available subjects and categories for question classification.
  const { data: subjects } = useSubjects();
  const { data: categories } = useCategories();

  // Initializes form registration, validation, submission, and error state.
  const {
    register,
    control,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: defaults(question) });

  // Provides operations for dynamically adding and removing MCQ options.
  const { fields, append, remove } = useFieldArray({ control, name: "options" });

  // Watches form values to update conditional fields and the live preview.
  const kind = watch("kind");
  const subjectId = watch("subject_id");
  const values = watch();

  // Restricts the available categories to those belonging to the selected subject.
  const cats = categories?.filter((c) => c.subject_id === subjectId) ?? [];

  /*
   * Converts validated form values into the API request format.
   * Sends a create or update request depending on whether an existing
   * question was supplied, then refreshes the question list and navigates
   * back to the question management page.
   */
  async function onSubmit(v: Values) {
    const body: QuestionInput = {
      kind: v.kind,
      text: v.text,
      options: v.kind === "mcq" ? v.options.map((o) => o.text) : [],
      correct_index: v.kind === "mcq" ? v.correct_index : undefined,
      correct_answer: v.kind === "true_false" ? v.correct_answer === "true" : undefined,
      explanation: v.explanation,
      subject_id: v.subject_id,
      category_id: v.category_id || null,
      difficulty: v.difficulty,
      marks: v.marks,
      negative_marks: v.negative_marks,
    };
    try {
      if (question) await api(`/admin/questions/${question.id}`, { method: "PUT", body });
      else await api("/admin/questions", { method: "POST", body });
      toast.success(question ? "Question updated" : "Question created");
      qc.invalidateQueries({ queryKey: ["questions"] });
      router.push("/admin/questions");
    } catch (e) {
      // Displays the normalized API or network error to the administrator.
      toast.error(errorMessage(e));
    }
  }

  // Builds preview options using fixed labels for true/false questions
  // and the current form entries for multiple-choice questions.
  const previewOptions =
    kind === "true_false"
      ? [
          { id: "true", text: "True" },
          { id: "false", text: "False" },
        ]
      : values.options.map((o, i) => ({ id: String(i), text: o.text }));

  // Resolves the preview's correct option identifier for the active question type.
  const previewCorrect = kind === "true_false" ? values.correct_answer : String(values.correct_index);

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <div className="space-y-5">
        <Card>
          <CardHeader>
            <CardTitle>Question</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Collects the question type and difficulty classification. */}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Type" htmlFor="kind">
                <Select id="kind" {...register("kind")}>
                  <option value="mcq">Multiple choice</option>
                  <option value="true_false">True / False</option>
                </Select>
              </Field>
              <Field label="Difficulty" htmlFor="difficulty">
                <Select id="difficulty" {...register("difficulty")}>
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </Select>
              </Field>
            </div>

            {/* Captures the question statement and displays validation errors. */}
            <Field label="Question text" htmlFor="text" error={errors.text?.message}>
              <Textarea id="text" rows={3} aria-invalid={!!errors.text} {...register("text")} />
            </Field>

            {/* Renders the option editor for MCQs or the answer selector for true/false questions. */}
            {kind === "mcq" ? (
              <fieldset className="space-y-2">
                <legend className="mb-1 text-sm font-medium">Options — select the correct one</legend>
                <Controller
                  control={control}
                  name="correct_index"
                  render={({ field }) => (
                    <>
                      {fields.map((f, i) => (
                        <div key={f.id} className="flex items-start gap-2">
                          {/* Uses a radio control to select the correct option by its current index. */}
                          <input
                            type="radio"
                            className="mt-3 size-4 accent-[var(--primary)]"
                            name="correct"
                            aria-label={`Option ${i + 1} is correct`}
                            checked={field.value === i}
                            onChange={() => field.onChange(i)}
                          />
                          <div className="flex-1">
                            {/* Registers each option's text and displays its field-level validation error. */}
                            <Input aria-label={`Option ${i + 1}`} placeholder={`Option ${i + 1}`} aria-invalid={!!errors.options?.[i]?.text} {...register(`options.${i}.text` as const)} />
                            {errors.options?.[i]?.text && <p className="mt-1 text-xs text-danger">{errors.options[i]?.text?.message}</p>}
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Remove option ${i + 1}`}
                            disabled={fields.length <= 2}
                            onClick={() => {
                              remove(i);
                              // Resets the selected answer when its index is at or beyond the new final option.
                              if (field.value >= fields.length - 1) field.onChange(0);
                            }}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      ))}
                    </>
                  )}
                />
                {/* Displays array-level and correct-option validation errors. */}
                {errors.options?.message && <p role="alert" className="text-xs text-danger">{errors.options.message}</p>}
                {errors.options?.root?.message && <p role="alert" className="text-xs text-danger">{errors.options.root.message}</p>}
                {errors.correct_index && <p role="alert" className="text-xs text-danger">{errors.correct_index.message}</p>}

                {/* Allows additional options until the six-option limit is reached. */}
                {fields.length < 6 && (
                  <Button type="button" variant="secondary" size="sm" onClick={() => append({ text: "" })}>
                    <Plus className="size-3.5" /> Add option
                  </Button>
                )}
              </fieldset>
            ) : (
              <Field label="Correct answer" htmlFor="correct_answer">
                <Select id="correct_answer" {...register("correct_answer")}>
                  <option value="true">True</option>
                  <option value="false">False</option>
                </Select>
              </Field>
            )}

            {/* Stores the explanation intended for display during result review. */}
            <Field label="Explanation (shown in the result review)" htmlFor="explanation">
              <Textarea id="explanation" rows={2} {...register("explanation")} />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Classification & marking</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {/* Loads subjects from the taxonomy query and requires a selection. */}
            <Field label="Subject" htmlFor="subject_id" error={errors.subject_id?.message}>
              <Select id="subject_id" aria-invalid={!!errors.subject_id} {...register("subject_id")}>
                <option value="">Select a subject…</option>
                {subjects?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>

            {/* Displays only categories associated with the selected subject. */}
            <Field label="Category" htmlFor="category_id">
              <Select id="category_id" disabled={!subjectId} {...register("category_id")}>
                <option value="">None</option>
                {cats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>

            {/* Captures the positive marks awarded for a correct answer. */}
            <Field label="Marks" htmlFor="marks" error={errors.marks?.message}>
              <Input id="marks" type="number" step="0.25" min="0" {...register("marks", { valueAsNumber: true })} />
            </Field>

            {/* Captures the deduction applied to an incorrect answer. */}
            <Field label="Negative marks" htmlFor="negative_marks" error={errors.negative_marks?.message} hint="Deducted for a wrong answer; unanswered costs nothing.">
              <Input id="negative_marks" type="number" step="0.25" min="0" {...register("negative_marks", { valueAsNumber: true })} />
            </Field>
          </CardContent>
        </Card>

        {/* Provides form submission and navigation actions. */}
        <div className="flex gap-2">
          <Button type="submit" loading={isSubmitting}>
            {question ? "Save changes" : "Create question"}
          </Button>
          <Button type="button" variant="secondary" onClick={() => router.push("/admin/questions")}>
            Cancel
          </Button>
        </div>
      </div>

      {/* Keeps the question preview visible alongside the form on larger screens. */}
      <aside className="lg:sticky lg:top-6 lg:self-start">
        <Card>
          <CardHeader>
            <CardTitle>Live preview</CardTitle>
          </CardHeader>
          <CardContent>
            <QuestionPreview
              text={values.text}
              options={previewOptions}
              correctId={previewCorrect}
              marks={Number.isFinite(values.marks) ? values.marks : undefined}
              negativeMarks={Number.isFinite(values.negative_marks) ? values.negative_marks : undefined}
              explanation={values.explanation}
            />
          </CardContent>
        </Card>
      </aside>
    </form>
  );
}
