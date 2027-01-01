
"use client";

/*
============================================================================
Examination Paper Builder
============================================================================

Purpose:
  Allows administrators to construct and configure an examination paper
  using manual question selection or automatic question generation.

Responsibilities:
  - Load the existing examination paper for editing.
  - Retrieve subjects and categories for question filtering.
  - Generate question selections using difficulty distribution criteria.
  - Search and filter questions from the question bank.
  - Add and remove questions from the examination paper.
  - Reorder selected questions.
  - Configure individual or uniform question marks.
  - Calculate total marks and difficulty distribution.
  - Save the configured paper to the backend.

Requirements:
  - FR-19: Manual examination paper creation.
  - FR-20: Automatic examination paper generation.
  - FR-21: Question selection and paper configuration.
  - FR-22: Save the examination paper.

============================================================================
*/

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Plus, Search, Shuffle, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { DifficultyBadge } from "@/components/question-bank/question-preview";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { useDebounce } from "@/hooks/use-debounce";
import { useCategories, useSubjects } from "@/hooks/use-taxonomy";
import { api, errorMessage, qs } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import type { Difficulty, Exam, Page, Question, SnapshotQuestion } from "@/types/api";

/*
============================================================================
Paper Question Representation
============================================================================
*/

// Represents a question selected for inclusion in the examination paper.
interface Item {
  id: string;
  text: string;
  difficulty: Difficulty;
  marks: number;
  subject: string;
}

/*
 * Converts a question-bank question into the simplified paper item format.
 *
 * Resolves the subject name separately so the paper builder can display
 * question details without retaining the complete Question object.
 */
const fromQuestion = (q: Question, subject: string): Item => ({ id: q.id, text: q.text, difficulty: q.difficulty, marks: q.marks, subject });

/*
============================================================================
Paper Builder Component
============================================================================
*/

/*
 * Provides the interface for constructing an examination paper.
 *
 * Supports automatic generation based on subject, category, question
 * count, difficulty distribution, and optional uniform marks.
 *
 * Also supports manual question selection, reordering, removal,
 * and saving the final question selection.
 */
export function PaperBuilder({ exam, onSaved }: { exam: Exam; onSaved: () => void }) {
  // Provides access to the React Query cache for refreshing saved paper data.
  const qc = useQueryClient();

  // Retrieves available subjects and categories for selection and filtering.
  const { data: subjects } = useSubjects();
  const { data: categories } = useCategories();

  // Resolves a subject ID into its display name.
  const subjectName = (id: string) => subjects?.find((s) => s.id === id)?.name ?? "";

  /*
   * Stores the currently selected examination questions.
   *
   * The list determines paper order, question count, and total marks.
   */
  const [items, setItems] = useState<Item[]>([]);

  // Stores an optional uniform marks value applied to every selected question.
  const [marksOverride, setMarksOverride] = useState<string>(exam.marks_per_question ? String(exam.marks_per_question) : "");

  // Tracks whether the current paper configuration differs from its loaded state.
  const [dirty, setDirty] = useState(false);

  // Tracks the loading state of the paper save operation.
  const [saving, setSaving] = useState(false);

  /*
   * Loads the current examination paper through the preview endpoint.
   *
   * The returned snapshot questions are converted into the simplified
   * Item representation used by the paper builder.
   */
  const preview = useQuery({
    queryKey: ["exam-preview", exam.id],
    queryFn: () => api<{ questions: SnapshotQuestion[] }>(`/admin/exams/${exam.id}/preview`),
  });

  /*
   * Synchronizes the local question list with the loaded paper preview.
   *
   * Updates the selection when preview data changes, provided the user
   * has not made local modifications to the paper.
   */
  useEffect(() => {
    if (preview.data && !dirty) {
      setItems(preview.data.questions.map((q) => ({ id: q.question_id, text: q.text, difficulty: q.difficulty, marks: q.marks, subject: q.subject_name })));
    }
  }, [preview.data, dirty]);

  /*
  ==========================================================================
  Manual Question Selection
  ==========================================================================
  */

  // Stores the question search text and selected filtering criteria.
  const [f, setF] = useState({ search: "", subject_id: "", difficulty: "" });

  // Debounces the search text to reduce unnecessary API requests while typing.
  const search = useDebounce(f.search);

  /*
   * Retrieves matching questions from the question bank.
   *
   * Search text, subject, and difficulty are included in the query key
   * so React Query maintains separate cached results for each filter.
   * Results are limited to eight questions per request.
   */
  const results = useQuery({
    queryKey: ["paper-search", search, f.subject_id, f.difficulty],
    queryFn: () => api<Page<Question>>(`/admin/questions${qs({ search, subject_id: f.subject_id, difficulty: f.difficulty, limit: 8, sort: "created_at" })}`),
  });

  /*
  ==========================================================================
  Automatic Question Generation
  ==========================================================================
  */

  // Stores the automatic generation criteria and their initial defaults.
  const [gen, setGen] = useState({ subject_id: "", category_id: "", total: 10, easy: 40, medium: 40, hard: 20, marks: "" });

  // Tracks whether the automatic generation request is in progress.
  const [generating, setGenerating] = useState(false);

  // Calculates the combined difficulty distribution percentage.
  const pctTotal = gen.easy + gen.medium + gen.hard;

  /*
   * Generates a question selection using the configured criteria.
   *
   * Sends subject, category, total question count, difficulty percentages,
   * and optional uniform marks to the backend generation endpoint.
   *
   * Replaces the current local selection with the generated questions.
   */
  async function generate() {
    setGenerating(true);

    try {
      // Requests an automatically generated examination question selection.
      const res = await api<{ questions: Question[] }>("/admin/exams/generate-paper", {
        method: "POST",
        body: {
          subject_id: gen.subject_id || null,
          category_ids: gen.category_id ? [gen.category_id] : [],
          total_questions: gen.total,
          easy_pct: gen.easy,
          medium_pct: gen.medium,
          hard_pct: gen.hard,
          marks_per_question: gen.marks ? Number(gen.marks) : null,
        },
      });

      // Replaces the current paper selection with the generated questions.
      setItems(res.questions.map((q) => fromQuestion(q, subjectName(q.subject_id))));

      // Applies the requested marks override when one was supplied.
      if (gen.marks) setMarksOverride(gen.marks);

      // Marks the paper as modified so the generated selection can be saved.
      setDirty(true);

      toast.success(`Selected ${res.questions.length} questions — review and save the paper.`);
    } catch (e) {
      // Reports errors returned by the generation request.
      toast.error(errorMessage(e));
    } finally {
      // Clears the generation loading state regardless of the outcome.
      setGenerating(false);
    }
  }

  /*
  ==========================================================================
  Paper Modification Operations
  ==========================================================================
  */

  /*
   * Adds a question to the current paper selection.
   *
   * Prevents adding a question whose ID is already present in the list.
   */
  const add = (q: Question) => {
    if (items.some((i) => i.id === q.id)) return;

    // Appends the selected question to the end of the paper.
    setItems((prev) => [...prev, fromQuestion(q, subjectName(q.subject_id))]);

    // Marks the paper as modified.
    setDirty(true);
  };

  /*
   * Moves a selected question one position up or down.
   *
   * Creates a new array and swaps the question at the specified index
   * with its adjacent question in the requested direction.
   */
  const move = (i: number, d: -1 | 1) => {
    setItems((prev) => {
      const next = [...prev];
      [next[i], next[i + d]] = [next[i + d], next[i]];
      return next;
    });

    // Marks the reordered paper as modified.
    setDirty(true);
  };

  /*
   * Removes a question from the current paper selection by its ID.
   */
  const remove = (id: string) => {
    // Retains every selected question except the one being removed.
    setItems((prev) => prev.filter((i) => i.id !== id));

    // Marks the paper as modified.
    setDirty(true);
  };

  /*
  ==========================================================================
  Paper Statistics
  ==========================================================================
  */

  // Converts the optional marks override into a number, or null when empty.
  const override = marksOverride ? Number(marksOverride) : null;

  // Calculates total marks using the override when present, otherwise question marks.
  const totalMarks = items.reduce((s, i) => s + (override ?? i.marks), 0);

  // Initializes counters for the three supported difficulty levels.
  const counts = { easy: 0, medium: 0, hard: 0 };

  // Counts the selected questions in each difficulty category.
  items.forEach((i) => counts[i.difficulty]++);

  /*
  ==========================================================================
  Save Examination Paper
  ==========================================================================
  */

  /*
   * Persists the current question selection and marks configuration.
   *
   * Sends the ordered question IDs and optional marks override to the
   * backend. On success, clears the modified state, invalidates the
   * paper preview query, and notifies the parent component.
   */
  async function save() {
    setSaving(true);

    try {
      // Saves the ordered question selection and marks override.
      await api(`/admin/exams/${exam.id}/paper`, { method: "PUT", body: { question_ids: items.map((i) => i.id), marks_per_question: override } });

      toast.success("Paper saved");

      // Marks the current local selection as synchronized with the saved paper.
      setDirty(false);

      // Refreshes the cached examination paper preview.
      await qc.invalidateQueries({ queryKey: ["exam-preview", exam.id] });

      // Notifies the parent that the paper has been saved.
      onSaved();
    } catch (e) {
      // Displays any error encountered while saving the paper.
      toast.error(errorMessage(e));
    } finally {
      // Clears the save loading state regardless of the outcome.
      setSaving(false);
    }
  }

  /*
  ==========================================================================
  Paper Builder Interface
  ==========================================================================
  */

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="space-y-5">
        {/* Automatic question generation configuration and controls. */}
        <Card>
          <CardHeader>
            <CardTitle>Automatic selection</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              {/* Subject filter for automatic question generation. */}
              <Field label="Subject" htmlFor="g-subject">
                <Select id="g-subject" value={gen.subject_id} onChange={(e) => setGen({ ...gen, subject_id: e.target.value, category_id: "" })}>
                  <option value="">Any subject</option>
                  {subjects?.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </Field>

              {/* Category filter, restricted to the selected subject. */}
              <Field label="Category" htmlFor="g-category">
                <Select id="g-category" value={gen.category_id} disabled={!gen.subject_id} onChange={(e) => setGen({ ...gen, category_id: e.target.value })}>
                  <option value="">Any category</option>
                  {categories?.filter((c) => c.subject_id === gen.subject_id).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>

              {/* Configures the requested number of generated questions. */}
              <Field label="Total questions" htmlFor="g-total">
                <Input id="g-total" type="number" min={1} max={500} value={gen.total} onChange={(e) => setGen({ ...gen, total: Number(e.target.value) })} />
              </Field>

              {/* Configures an optional common marks value for generated questions. */}
              <Field label="Marks per question (optional)" htmlFor="g-marks" hint="Leave empty to keep each question's own marks.">
                <Input id="g-marks" type="number" min={0} step="0.25" value={gen.marks} onChange={(e) => setGen({ ...gen, marks: e.target.value })} />
              </Field>
            </div>

            {/* Difficulty distribution configuration. */}
            <fieldset>
              <legend className="mb-1 text-sm font-medium">Difficulty mix (%)</legend>
              <div className="grid grid-cols-3 gap-2">
                {(["easy", "medium", "hard"] as const).map((k) => (
                  <div key={k}>
                    <label htmlFor={`g-${k}`} className="text-xs capitalize text-muted-foreground">
                      {k}
                    </label>
                    <Input id={`g-${k}`} type="number" min={0} max={100} value={gen[k]} onChange={(e) => setGen({ ...gen, [k]: Number(e.target.value) })} />
                  </div>
                ))}
              </div>

              {/* Displays the combined difficulty percentage and its validity. */}
              <p className={`mt-1 text-xs ${pctTotal === 100 ? "text-muted-foreground" : "text-danger"}`}>Total: {pctTotal}% {pctTotal !== 100 && "(must be 100)"}</p>
            </fieldset>

            {/* Starts automatic generation when the configured distribution is valid. */}
            <Button onClick={generate} loading={generating} disabled={pctTotal !== 100 || gen.total < 1}>
              <Shuffle className="size-4" /> Generate selection
            </Button>
          </CardContent>
        </Card>

        {/* Manual question search and selection interface. */}
        <Card>
          <CardHeader>
            <CardTitle>Manual selection</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-3">
              {/* Search input for finding questions by their content. */}
              <div className="relative sm:col-span-3">
                <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" aria-hidden />
                <Input aria-label="Search questions" className="pl-9" placeholder="Search questions" value={f.search} onChange={(e) => setF({ ...f, search: e.target.value })} />
              </div>

              {/* Filters questions by subject. */}
              <Select aria-label="Subject filter" className="sm:col-span-2" value={f.subject_id} onChange={(e) => setF({ ...f, subject_id: e.target.value })}>
                <option value="">All subjects</option>
                {subjects?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>

              {/* Filters questions by difficulty level. */}
              <Select aria-label="Difficulty filter" value={f.difficulty} onChange={(e) => setF({ ...f, difficulty: e.target.value })}>
                <option value="">Any level</option>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </Select>
            </div>

            {/* Displays matching question-bank entries with add controls. */}
            <ul className="divide-y rounded-lg border">
              {results.data?.items.map((q) => {
                // Checks whether the question is already included in the paper.
                const added = items.some((i) => i.id === q.id);

                return (
                  <li key={q.id} className="flex items-center gap-2 p-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm">{q.text}</p>
                      <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                        <DifficultyBadge value={q.difficulty} /> {subjectName(q.subject_id)} · {formatNumber(q.marks)} mark(s)
                      </p>
                    </div>

                    {/* Prevents adding a question that is already selected. */}
                    <Button size="sm" variant={added ? "ghost" : "secondary"} disabled={added} onClick={() => add(q)} aria-label={`Add question: ${q.text.slice(0, 40)}`}>
                      <Plus className="size-3.5" /> {added ? "Added" : "Add"}
                    </Button>
                  </li>
                );
              })}

              {/* Displays an empty result message when no questions match the filters. */}
              {results.data && results.data.items.length === 0 && <li className="p-4 text-center text-sm text-muted-foreground">No matching questions.</li>}
            </ul>

            {/* Indicates that additional matching questions exist beyond the displayed results. */}
            {results.data && results.data.total > 8 && <p className="text-xs text-muted-foreground">Showing 8 of {results.data.total}. Refine the search to narrow down.</p>}
          </CardContent>
        </Card>
      </div>

      {/* Selected paper preview and ordering controls. */}
      <Card className="h-fit lg:sticky lg:top-6">
        <CardHeader className="flex-row items-center justify-between">
          <div>
            {/* Displays question count, total marks, and difficulty distribution. */}
            <CardTitle>Paper ({items.length} questions)</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              {formatNumber(totalMarks)} marks · {counts.easy} easy · {counts.medium} medium · {counts.hard} hard
            </p>
          </div>

          {/* Saves the current paper configuration when it has been modified. */}
          <Button onClick={save} loading={saving} disabled={!dirty}>
            Save paper
          </Button>
        </CardHeader>

        <CardContent className="space-y-3">
          {/* Configures a uniform marks override for the selected questions. */}
          <Field label="Marks per question override" htmlFor="override" hint="Optional. Applies the same marks to every question when published.">
            <Input
              id="override"
              type="number"
              min={0}
              step="0.25"
              value={marksOverride}
              onChange={(e) => {
                setMarksOverride(e.target.value);
                setDirty(true);
              }}
            />
          </Field>

          {/* Displays an empty state when no questions have been selected. */}
          {items.length === 0 ? (
            <EmptyState title="No questions yet">Add questions manually or generate a selection.</EmptyState>
          ) : (
            /* Displays selected questions in their current examination order. */
            <ol className="divide-y rounded-lg border">
              {items.map((q, i) => (
                <li key={q.id} className="flex items-center gap-2 p-2.5">
                  {/* Displays the question's current position in the paper. */}
                  <span className="w-6 text-center text-xs tabular-nums text-muted-foreground">{i + 1}</span>

                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm">{q.text}</p>
                    <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                      <DifficultyBadge value={q.difficulty} /> {q.subject} · {formatNumber(override ?? q.marks)} mark(s)
                    </p>
                  </div>

                  {/* Moves the question one position toward the beginning of the paper. */}
                  <Button variant="ghost" size="icon" className="size-7" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">
                    <ArrowUp className="size-3.5" />
                  </Button>

                  {/* Moves the question one position toward the end of the paper. */}
                  <Button variant="ghost" size="icon" className="size-7" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label="Move down">
                    <ArrowDown className="size-3.5" />
                  </Button>

                  {/* Removes the question from the selected paper. */}
                  <Button variant="ghost" size="icon" className="size-7" onClick={() => remove(q.id)} aria-label="Remove question">
                    <X className="size-3.5" />
                  </Button>
                </li>
              ))}
            </ol>
          )}

          {/* Clears the entire question selection and marks the paper as modified. */}
          {items.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => { setItems([]); setDirty(true); }}>
              <Trash2 className="size-3.5" /> Clear all
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
