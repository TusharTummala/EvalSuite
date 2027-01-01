
/*
============================================================================
Question Bank Management
============================================================================

Purpose:
  Provides administrators with an interface for managing the reusable
  question bank.

Responsibilities:
  - Retrieve paginated questions from the administration API.
  - Search questions using debounced text input.
  - Filter questions by subject, category, difficulty, type, and status.
  - Sort questions by supported fields and sort direction.
  - Display question details, marks, difficulty, and usage count.
  - Preview question content, options, answers, and explanations.
  - Navigate to question creation and editing pages.
  - Archive questions and restore previously archived questions.
  - Import questions through the question import dialog.
  - Export questions in CSV and JSON formats.
  - Refresh question queries after successful archive operations.
  - Display loading states, empty states, and API errors.

============================================================================
*/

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

/*
 * Renders and manages the administrator question bank.
 *
 * Coordinates question retrieval, taxonomy filters, search, sorting,
 * pagination, preview and import dialogs, exports, and archive operations.
 */
export default function QuestionsPage() {
  const qc = useQueryClient();

  // Retrieves subjects and categories for the question filters and table.
  const { data: subjects } = useSubjects();
  const { data: categories } = useCategories();

  // Stores the current question search, filter, and sorting configuration.
  const [f, setF] = useState({ search: "", subject_id: "", category_id: "", difficulty: "", kind: "", status: "active", sort: "created_at", order: "desc" });

  // Tracks the current page of question results.
  const [page, setPage] = useState(1);

  // Stores the question selected for preview and controls the import dialog.
  const [preview, setPreview] = useState<Question | null>(null);
  const [importing, setImporting] = useState(false);

  // Debounces the search input before using it in the API query.
  const search = useDebounce(f.search);

  // Combines the active filters, sorting options, and pagination parameters.
  const params = { ...f, search, page, limit: 15 };

  /*
   * Retrieves a paginated question list using the current query parameters.
   *
   * Retains previous results while a new query is loading to reduce
   * unnecessary layout changes during filtering and pagination.
   */
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["questions", params],
    queryFn: () => api<Page<Question>>(`/admin/questions${qs(params)}`),
    placeholderData: (p) => p,
  });

  /*
   * Updates one or more question filters or sorting options.
   *
   * Merges the supplied changes with the existing filter configuration
   * and resets pagination to the first page.
   */
  const set = (patch: Partial<typeof f>) => {
    setF((prev) => ({ ...prev, ...patch }));
    setPage(1);
  };

  // Resolves a subject ID to its display name, falling back to an em dash.
  const subjectName = (id: string) => subjects?.find((s) => s.id === id)?.name ?? "—";

  // Resolves a category ID to its display name when the category is available.
  const categoryName = (id: string | null) => categories?.find((c) => c.id === id)?.name;

  /*
   * Archives an active question or restores an archived question.
   *
   * Uses the corresponding API endpoint based on the question's current
   * archived state. On success, displays a notification and invalidates
   * the question queries so the list can reflect the updated state.
   */
  async function toggleArchive(q: Question) {
    try {
      await api(`/admin/questions/${q.id}/${q.archived ? "restore" : "archive"}`, { method: "POST" });
      toast.success(q.archived ? "Question restored" : "Question archived");
      qc.invalidateQueries({ queryKey: ["questions"] });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  // Builds the CSV export URL using the currently selected subject and status.
  const exportHref = `/api/v1/admin/questions/export${qs({ subject_id: f.subject_id, status: f.status })}`;

  // Extends the CSV export URL with the JSON format parameter.
  const exportJson = exportHref + (exportHref.includes("?") ? "&" : "?") + "format=json";

  return (
    <>
      {/* Displays the question bank heading and available management actions. */}
      <PageHeader
        title="Question bank"
        description="Create, organise and reuse questions."
        actions={
          <>
            {/* Opens the question import dialog. */}
            <Button variant="secondary" onClick={() => setImporting(true)}>
              <Upload className="size-4" /> Import
            </Button>

            {/* Downloads the filtered question export in CSV format. */}
            <Button variant="secondary" asChild>
              <a href={exportHref} download>
                <Download className="size-4" /> CSV
              </a>
            </Button>

            {/* Downloads the filtered question export in JSON format. */}
            <Button variant="secondary" asChild>
              <a href={exportJson} download>
                <Download className="size-4" /> JSON
              </a>
            </Button>

            {/* Navigates to the new question creation page. */}
            <Button asChild>
              <Link href="/admin/questions/new">
                <Plus className="size-4" /> New question
              </Link>
            </Button>
          </>
        }
      />

      {/* Provides search, taxonomy filters, question attributes, and sorting controls. */}
      <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {/* Searches question text using the debounced search value. */}
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" aria-hidden />
          <Input aria-label="Search questions" className="pl-9" placeholder="Search question text" value={f.search} onChange={(e) => set({ search: e.target.value })} />
        </div>

        {/* Filters questions by subject and clears the selected category when changed. */}
        <Select aria-label="Subject" value={f.subject_id} onChange={(e) => set({ subject_id: e.target.value, category_id: "" })}>
          <option value="">All subjects</option>
          {subjects?.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>

        {/* Filters categories belonging to the selected subject. */}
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

        {/* Filters questions by difficulty level. */}
        <Select aria-label="Difficulty" value={f.difficulty} onChange={(e) => set({ difficulty: e.target.value })}>
          <option value="">Any difficulty</option>
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </Select>

        {/* Filters questions by question type. */}
        <Select aria-label="Type" value={f.kind} onChange={(e) => set({ kind: e.target.value })}>
          <option value="">Any type</option>
          <option value="mcq">Multiple choice</option>
          <option value="true_false">True / False</option>
        </Select>

        {/* Filters questions by active, archived, or all statuses. */}
        <Select aria-label="Status" value={f.status} onChange={(e) => set({ status: e.target.value })}>
          <option value="active">Active</option>
          <option value="archived">Archived</option>
          <option value="all">All</option>
        </Select>

        {/* Provides the sort field and ascending/descending direction controls. */}
        <div className="flex gap-2">
          <Select aria-label="Sort by" value={f.sort} onChange={(e) => set({ sort: e.target.value })}>
            <option value="created_at">Newest</option>
            <option value="updated_at">Recently edited</option>
            <option value="marks">Marks</option>
            <option value="usage_count">Usage</option>
            <option value="text">Text</option>
          </Select>

          {/* Toggles the current sort direction. */}
          <Button variant="secondary" size="icon" className="h-10 w-10 shrink-0" aria-label={f.order === "desc" ? "Sort descending" : "Sort ascending"} onClick={() => set({ order: f.order === "desc" ? "asc" : "desc" })}>
            {f.order === "desc" ? <ArrowDown className="size-4" /> : <ArrowUp className="size-4" />}
          </Button>
        </div>
      </div>

      {/* Displays API errors and allows the current query to be retried. */}
      {error && <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />}

      {/* Displays loading, empty, or populated question-list states. */}
      {isLoading ? (
        <ListSkeleton />
      ) : data && data.items.length === 0 ? (
        <EmptyState icon={<BookOpen className="size-8" />} title="No questions match">
          Adjust the filters, add a question, or import a CSV file.
        </EmptyState>
      ) : (
        data && (
          <>
            {/* Displays question records and their associated metadata. */}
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
                    {/* Displays question text, type, and archived status. */}
                    <Td className="max-w-md">
                      <p className="line-clamp-2 font-medium">{q.text}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {q.kind === "mcq" ? "Multiple choice" : "True / False"}
                        {q.archived && <Badge className="ml-2">Archived</Badge>}
                      </p>
                    </Td>

                    {/* Displays the associated subject and optional category names. */}
                    <Td>
                      {subjectName(q.subject_id)}
                      {categoryName(q.category_id) && <span className="block text-xs text-muted-foreground">{categoryName(q.category_id)}</span>}
                    </Td>

                    {/* Displays the question difficulty indicator. */}
                    <Td>
                      <DifficultyBadge value={q.difficulty} />
                    </Td>

                    {/* Displays positive marks and any configured negative marks. */}
                    <Td className="tabular-nums">
                      {formatNumber(q.marks)}
                      {q.negative_marks > 0 && <span className="text-xs text-danger"> −{formatNumber(q.negative_marks)}</span>}
                    </Td>

                    {/* Displays the number of times the question has been used. */}
                    <Td className="tabular-nums text-muted-foreground">{q.usage_count}</Td>

                    {/* Provides question preview, editing, and archive/restore actions. */}
                    <Td>
                      <div className="flex justify-end gap-1">
                        {/* Opens a preview of the selected question. */}
                        <Button variant="ghost" size="icon" aria-label="Preview question" onClick={() => setPreview(q)}>
                          <Eye className="size-4" />
                        </Button>

                        {/* Navigates to the question editing page. */}
                        <Button variant="ghost" size="icon" aria-label="Edit question" asChild>
                          <Link href={`/admin/questions/${q.id}`}>
                            <Pencil className="size-4" />
                          </Link>
                        </Button>

                        {/* Archives an active question or restores an archived question. */}
                        <Button variant="ghost" size="icon" aria-label={q.archived ? "Restore question" : "Archive question"} onClick={() => toggleArchive(q)}>
                          {q.archived ? <RotateCcw className="size-4" /> : <Archive className="size-4" />}
                        </Button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>

            {/* Provides navigation through the paginated question results. */}
            <Pagination page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
          </>
        )
      )}

      {/* Displays the selected question in a preview dialog. */}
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

      {/* Provides the question import workflow. */}
      <ImportDialog open={importing} onOpenChange={setImporting} />
    </>
  );
}
