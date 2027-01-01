"use client";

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
  .superRefine((v, ctx) => {
    if (v.negative_marks > v.marks) ctx.addIssue({ code: "custom", path: ["negative_marks"], message: "Cannot exceed the marks" });
    if (v.kind === "mcq") {
      if (v.options.length < 2) ctx.addIssue({ code: "custom", path: ["options"], message: "Add at least 2 options" });
      v.options.forEach((o, i) => {
        if (!o.text) ctx.addIssue({ code: "custom", path: ["options", i, "text"], message: "Option cannot be empty" });
      });
      const texts = v.options.map((o) => o.text.toLowerCase());
      if (new Set(texts).size !== texts.length) ctx.addIssue({ code: "custom", path: ["options"], message: "Options must be distinct" });
      if (v.correct_index >= v.options.length) ctx.addIssue({ code: "custom", path: ["correct_index"], message: "Select the correct option" });
    }
  });
type Values = z.infer<typeof schema>;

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

export function QuestionForm({ question }: { question?: Question }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { data: subjects } = useSubjects();
  const { data: categories } = useCategories();
  const {
    register,
    control,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: defaults(question) });
  const { fields, append, remove } = useFieldArray({ control, name: "options" });

  const kind = watch("kind");
  const subjectId = watch("subject_id");
  const values = watch();
  const cats = categories?.filter((c) => c.subject_id === subjectId) ?? [];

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
      toast.error(errorMessage(e));
    }
  }

  const previewOptions =
    kind === "true_false"
      ? [
          { id: "true", text: "True" },
          { id: "false", text: "False" },
        ]
      : values.options.map((o, i) => ({ id: String(i), text: o.text }));
  const previewCorrect = kind === "true_false" ? values.correct_answer : String(values.correct_index);

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <div className="space-y-5">
        <Card>
          <CardHeader>
            <CardTitle>Question</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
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
            <Field label="Question text" htmlFor="text" error={errors.text?.message}>
              <Textarea id="text" rows={3} aria-invalid={!!errors.text} {...register("text")} />
            </Field>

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
                          <input
                            type="radio"
                            className="mt-3 size-4 accent-[var(--primary)]"
                            name="correct"
                            aria-label={`Option ${i + 1} is correct`}
                            checked={field.value === i}
                            onChange={() => field.onChange(i)}
                          />
                          <div className="flex-1">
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
                {errors.options?.message && <p role="alert" className="text-xs text-danger">{errors.options.message}</p>}
                {errors.options?.root?.message && <p role="alert" className="text-xs text-danger">{errors.options.root.message}</p>}
                {errors.correct_index && <p role="alert" className="text-xs text-danger">{errors.correct_index.message}</p>}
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
            <Field label="Marks" htmlFor="marks" error={errors.marks?.message}>
              <Input id="marks" type="number" step="0.25" min="0" {...register("marks", { valueAsNumber: true })} />
            </Field>
            <Field label="Negative marks" htmlFor="negative_marks" error={errors.negative_marks?.message} hint="Deducted for a wrong answer; unanswered costs nothing.">
              <Input id="negative_marks" type="number" step="0.25" min="0" {...register("negative_marks", { valueAsNumber: true })} />
            </Field>
          </CardContent>
        </Card>

        <div className="flex gap-2">
          <Button type="submit" loading={isSubmitting}>
            {question ? "Save changes" : "Create question"}
          </Button>
          <Button type="button" variant="secondary" onClick={() => router.push("/admin/questions")}>
            Cancel
          </Button>
        </div>
      </div>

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
