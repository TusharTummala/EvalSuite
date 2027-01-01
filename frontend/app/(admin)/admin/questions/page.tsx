"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArrowDown, ArrowUp, BookOpen, Download, Eye, Pencil, Plus, RotateCcw, Search, Upload } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { ImportDialog } from "@/components/question-bank/import-dialog";
import { DifficultyBadge, QuestionPreview } from "@/components/question-bank/question-preview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { ListSkeleton } from "@/components/ui/skeleton";
import { Table, Td, Th } from "@/components/ui/table";
import { useDebounce } from "@/hooks/use-debounce";
import { useCategories, useSubjects } from "@/hooks/use-taxonomy";
import { api, errorMessage, qs } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import type { Page, Question } from "@/types/api";

export default function QuestionsPage() {
  const qc = useQueryClient();
  const { data: subjects } = useSubjects();
  const { data: categories } = useCategories();
  const [f, setF] = useState({ search: "", subject_id: "", category_id: "", difficulty: "", kind: "", status: "active", sort: "created_at", order: "desc" });
  const [page, setPage] = useState(1);
  const [preview, setPreview] = useState<Question | null>(null);
  const [importing, setImporting] = useState(false);
  const search = useDebounce(f.search);

  const params = { ...f, search, page, limit: 15 };
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["questions", params],
    queryFn: () => api<Page<Question>>(`/admin/questions${qs(params)}`),
    placeholderData: (p) => p,
  });

  const set = (patch: Partial<typeof f>) => {
    setF((prev) => ({ ...prev, ...patch }));
    setPage(1);
  };
  const subjectName = (id: string) => subjects?.find((s) => s.id === id)?.name ?? "—";
  const categoryName = (id: string | null) => categories?.find((c) => c.id === id)?.name;

  async function toggleArchive(q: Question) {
    try {
      await api(`/admin/questions/${q.id}/${q.archived ? "restore" : "archive"}`, { method: "POST" });
      toast.success(q.archived ? "Question restored" : "Question archived");
      qc.invalidateQueries({ queryKey: ["questions"] });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const exportHref = `/api/v1/admin/questions/export${qs({ subject_id: f.subject_id, status: f.status })}`;
  const exportJson = exportHref + (exportHref.includes("?") ? "&" : "?") + "format=json";

  return (
    <>
      <PageHeader
        title="Question bank"
        description="Create, organise and reuse questions."
        actions={
          <>
            <Button variant="secondary" onClick={() => setImporting(true)}>
              <Upload className="size-4" /> Import
            </Button>
            <Button variant="secondary" asChild>
              <a href={exportHref} download>
                <Download className="size-4" /> CSV
              </a>
            </Button>
            <Button variant="secondary" asChild>
              <a href={exportJson} download>
                <Download className="size-4" /> JSON
              </a>
            </Button>
            <Button asChild>
              <Link href="/admin/questions/new">
                <Plus className="size-4" /> New question
              </Link>
            </Button>
          </>
        }
      />

      <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" aria-hidden />
          <Input aria-label="Search questions" className="pl-9" placeholder="Search question text" value={f.search} onChange={(e) => set({ search: e.target.value })} />
        </div>
        <Select aria-label="Subject" value={f.subject_id} onChange={(e) => set({ subject_id: e.target.value, category_id: "" })}>
          <option value="">All subjects</option>
          {subjects?.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
        <Select aria-label="Category" value={f.category_id} disabled={!f.subject_id} onChange={(e) => set({ category_id: e.target.value })}>
          <option value="">All categories</option>
          {categories
            ?.filter((c) => c.subject_id === f.subject_id)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
        </Select>
        <Select aria-label="Difficulty" value={f.difficulty} onChange={(e) => set({ difficulty: e.target.value })}>
          <option value="">Any difficulty</option>
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </Select>
        <Select aria-label="Type" value={f.kind} onChange={(e) => set({ kind: e.target.value })}>
          <option value="">Any type</option>
          <option value="mcq">Multiple choice</option>
          <option value="true_false">True / False</option>
        </Select>
        <Select aria-label="Status" value={f.status} onChange={(e) => set({ status: e.target.value })}>
          <option value="active">Active</option>
          <option value="archived">Archived</option>
          <option value="all">All</option>
        </Select>
        <div className="flex gap-2">
          <Select aria-label="Sort by" value={f.sort} onChange={(e) => set({ sort: e.target.value })}>
            <option value="created_at">Newest</option>
            <option value="updated_at">Recently edited</option>
            <option value="marks">Marks</option>
            <option value="usage_count">Usage</option>
            <option value="text">Text</option>
          </Select>
          <Button variant="secondary" size="icon" className="h-10 w-10 shrink-0" aria-label={f.order === "desc" ? "Sort descending" : "Sort ascending"} onClick={() => set({ order: f.order === "desc" ? "asc" : "desc" })}>
            {f.order === "desc" ? <ArrowDown className="size-4" /> : <ArrowUp className="size-4" />}
          </Button>
        </div>
      </div>

      {error && <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />}
      {isLoading ? (
        <ListSkeleton />
      ) : data && data.items.length === 0 ? (
        <EmptyState icon={<BookOpen className="size-8" />} title="No questions match">
          Adjust the filters, add a question, or import a CSV file.
        </EmptyState>
      ) : (
        data && (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Question</Th>
                  <Th>Subject</Th>
                  <Th>Level</Th>
                  <Th>Marks</Th>
                  <Th>Used</Th>
                  <Th className="text-right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((q) => (
                  <tr key={q.id}>
                    <Td className="max-w-md">
                      <p className="line-clamp-2 font-medium">{q.text}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {q.kind === "mcq" ? "Multiple choice" : "True / False"}
                        {q.archived && <Badge className="ml-2">Archived</Badge>}
                      </p>
                    </Td>
                    <Td>
                      {subjectName(q.subject_id)}
                      {categoryName(q.category_id) && <span className="block text-xs text-muted-foreground">{categoryName(q.category_id)}</span>}
                    </Td>
                    <Td>
                      <DifficultyBadge value={q.difficulty} />
                    </Td>
                    <Td className="tabular-nums">
                      {formatNumber(q.marks)}
                      {q.negative_marks > 0 && <span className="text-xs text-danger"> −{formatNumber(q.negative_marks)}</span>}
                    </Td>
                    <Td className="tabular-nums text-muted-foreground">{q.usage_count}</Td>
                    <Td>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" aria-label="Preview question" onClick={() => setPreview(q)}>
                          <Eye className="size-4" />
                        </Button>
                        <Button variant="ghost" size="icon" aria-label="Edit question" asChild>
                          <Link href={`/admin/questions/${q.id}`}>
                            <Pencil className="size-4" />
                          </Link>
                        </Button>
                        <Button variant="ghost" size="icon" aria-label={q.archived ? "Restore question" : "Archive question"} onClick={() => toggleArchive(q)}>
                          {q.archived ? <RotateCcw className="size-4" /> : <Archive className="size-4" />}
                        </Button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
          </>
        )
      )}

      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent title="Question preview" className="max-w-xl">
          {preview && (
            <QuestionPreview
              text={preview.text}
              options={preview.options}
              correctId={preview.correct_option_id}
              marks={preview.marks}
              negativeMarks={preview.negative_marks}
              explanation={preview.explanation}
            />
          )}
        </DialogContent>
      </Dialog>
      <ImportDialog open={importing} onOpenChange={setImporting} />
    </>
  );
}
