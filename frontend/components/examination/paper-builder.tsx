"use client";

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

interface Item {
  id: string;
  text: string;
  difficulty: Difficulty;
  marks: number;
  subject: string;
}

const fromQuestion = (q: Question, subject: string): Item => ({ id: q.id, text: q.text, difficulty: q.difficulty, marks: q.marks, subject });

/** FR-19..FR-22: build the paper manually or generate it automatically, then save it. */
export function PaperBuilder({ exam, onSaved }: { exam: Exam; onSaved: () => void }) {
  const qc = useQueryClient();
  const { data: subjects } = useSubjects();
  const { data: categories } = useCategories();
  const subjectName = (id: string) => subjects?.find((s) => s.id === id)?.name ?? "";

  const [items, setItems] = useState<Item[]>([]);
  const [marksOverride, setMarksOverride] = useState<string>(exam.marks_per_question ? String(exam.marks_per_question) : "");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  // Load the current draft selection through the preview endpoint.
  const preview = useQuery({
    queryKey: ["exam-preview", exam.id],
    queryFn: () => api<{ questions: SnapshotQuestion[] }>(`/admin/exams/${exam.id}/preview`),
  });
  useEffect(() => {
    if (preview.data && !dirty) {
      setItems(preview.data.questions.map((q) => ({ id: q.question_id, text: q.text, difficulty: q.difficulty, marks: q.marks, subject: q.subject_name })));
    }
  }, [preview.data, dirty]);

  // Manual search
  const [f, setF] = useState({ search: "", subject_id: "", difficulty: "" });
  const search = useDebounce(f.search);
  const results = useQuery({
    queryKey: ["paper-search", search, f.subject_id, f.difficulty],
    queryFn: () => api<Page<Question>>(`/admin/questions${qs({ search, subject_id: f.subject_id, difficulty: f.difficulty, limit: 8, sort: "created_at" })}`),
  });

  // Automatic generation
  const [gen, setGen] = useState({ subject_id: "", category_id: "", total: 10, easy: 40, medium: 40, hard: 20, marks: "" });
  const [generating, setGenerating] = useState(false);
  const pctTotal = gen.easy + gen.medium + gen.hard;

  async function generate() {
    setGenerating(true);
    try {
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
      setItems(res.questions.map((q) => fromQuestion(q, subjectName(q.subject_id))));
      if (gen.marks) setMarksOverride(gen.marks);
      setDirty(true);
      toast.success(`Selected ${res.questions.length} questions — review and save the paper.`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setGenerating(false);
    }
  }

  const add = (q: Question) => {
    if (items.some((i) => i.id === q.id)) return;
    setItems((prev) => [...prev, fromQuestion(q, subjectName(q.subject_id))]);
    setDirty(true);
  };
  const move = (i: number, d: -1 | 1) => {
    setItems((prev) => {
      const next = [...prev];
      [next[i], next[i + d]] = [next[i + d], next[i]];
      return next;
    });
    setDirty(true);
  };
  const remove = (id: string) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
    setDirty(true);
  };

  const override = marksOverride ? Number(marksOverride) : null;
  const totalMarks = items.reduce((s, i) => s + (override ?? i.marks), 0);
  const counts = { easy: 0, medium: 0, hard: 0 };
  items.forEach((i) => counts[i.difficulty]++);

  async function save() {
    setSaving(true);
    try {
      await api(`/admin/exams/${exam.id}/paper`, { method: "PUT", body: { question_ids: items.map((i) => i.id), marks_per_question: override } });
      toast.success("Paper saved");
      setDirty(false);
      await qc.invalidateQueries({ queryKey: ["exam-preview", exam.id] });
      onSaved();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="space-y-5">
        <Card>
          <CardHeader>
            <CardTitle>Automatic selection</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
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
              <Field label="Total questions" htmlFor="g-total">
                <Input id="g-total" type="number" min={1} max={500} value={gen.total} onChange={(e) => setGen({ ...gen, total: Number(e.target.value) })} />
              </Field>
              <Field label="Marks per question (optional)" htmlFor="g-marks" hint="Leave empty to keep each question's own marks.">
                <Input id="g-marks" type="number" min={0} step="0.25" value={gen.marks} onChange={(e) => setGen({ ...gen, marks: e.target.value })} />
              </Field>
            </div>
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
              <p className={`mt-1 text-xs ${pctTotal === 100 ? "text-muted-foreground" : "text-danger"}`}>Total: {pctTotal}% {pctTotal !== 100 && "(must be 100)"}</p>
            </fieldset>
            <Button onClick={generate} loading={generating} disabled={pctTotal !== 100 || gen.total < 1}>
              <Shuffle className="size-4" /> Generate selection
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Manual selection</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="relative sm:col-span-3">
                <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" aria-hidden />
                <Input aria-label="Search questions" className="pl-9" placeholder="Search questions" value={f.search} onChange={(e) => setF({ ...f, search: e.target.value })} />
              </div>
              <Select aria-label="Subject filter" className="sm:col-span-2" value={f.subject_id} onChange={(e) => setF({ ...f, subject_id: e.target.value })}>
                <option value="">All subjects</option>
                {subjects?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
              <Select aria-label="Difficulty filter" value={f.difficulty} onChange={(e) => setF({ ...f, difficulty: e.target.value })}>
                <option value="">Any level</option>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </Select>
            </div>
            <ul className="divide-y rounded-lg border">
              {results.data?.items.map((q) => {
                const added = items.some((i) => i.id === q.id);
                return (
                  <li key={q.id} className="flex items-center gap-2 p-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm">{q.text}</p>
                      <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                        <DifficultyBadge value={q.difficulty} /> {subjectName(q.subject_id)} · {formatNumber(q.marks)} mark(s)
                      </p>
                    </div>
                    <Button size="sm" variant={added ? "ghost" : "secondary"} disabled={added} onClick={() => add(q)} aria-label={`Add question: ${q.text.slice(0, 40)}`}>
                      <Plus className="size-3.5" /> {added ? "Added" : "Add"}
                    </Button>
                  </li>
                );
              })}
              {results.data && results.data.items.length === 0 && <li className="p-4 text-center text-sm text-muted-foreground">No matching questions.</li>}
            </ul>
            {results.data && results.data.total > 8 && <p className="text-xs text-muted-foreground">Showing 8 of {results.data.total}. Refine the search to narrow down.</p>}
          </CardContent>
        </Card>
      </div>

      <Card className="h-fit lg:sticky lg:top-6">
        <CardHeader className="flex-row items-center justify-between">
          <div>
            <CardTitle>Paper ({items.length} questions)</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              {formatNumber(totalMarks)} marks · {counts.easy} easy · {counts.medium} medium · {counts.hard} hard
            </p>
          </div>
          <Button onClick={save} loading={saving} disabled={!dirty}>
            Save paper
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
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
          {items.length === 0 ? (
            <EmptyState title="No questions yet">Add questions manually or generate a selection.</EmptyState>
          ) : (
            <ol className="divide-y rounded-lg border">
              {items.map((q, i) => (
                <li key={q.id} className="flex items-center gap-2 p-2.5">
                  <span className="w-6 text-center text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm">{q.text}</p>
                    <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                      <DifficultyBadge value={q.difficulty} /> {q.subject} · {formatNumber(override ?? q.marks)} mark(s)
                    </p>
                  </div>
                  <Button variant="ghost" size="icon" className="size-7" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">
                    <ArrowUp className="size-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="size-7" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label="Move down">
                    <ArrowDown className="size-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="size-7" onClick={() => remove(q.id)} aria-label="Remove question">
                    <X className="size-3.5" />
                  </Button>
                </li>
              ))}
            </ol>
          )}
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
