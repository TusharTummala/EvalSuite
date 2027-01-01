
/*
============================================================================
Subjects and Categories Management
============================================================================

Purpose:
  Provides administrators with an interface for organizing the question
  bank into subjects and their associated categories.

Responsibilities:
  - Retrieve subjects and categories using taxonomy hooks.
  - Display subjects with their descriptions and associated categories.
  - Create and edit subjects.
  - Create and rename categories within a subject.
  - Delete subjects and categories through confirmation dialogs.
  - Validate subject and category names using form constraints.
  - Refresh taxonomy queries after successful mutations.
  - Display operation success and error notifications.

============================================================================
*/

"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FolderTree, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { ListSkeleton } from "@/components/ui/skeleton";
import { useCategories, useSubjects } from "@/hooks/use-taxonomy";
import { api, errorMessage } from "@/lib/api";
import type { Category, Subject } from "@/types/api";

/*
 * Represents the currently active taxonomy editor.
 *
 * Subject editors hold an optional subject record.
 * Category editors hold the parent subject ID and an optional category.
 * A null value indicates that the editor is closed.
 */
type Editor = { kind: "subject"; item: Subject | null } | { kind: "category"; subjectId: string; item: Category | null } | null;

/*
 * Renders and manages subject and category administration.
 *
 * Coordinates taxonomy queries, editor state, API mutations,
 * deletion confirmation, and query-cache invalidation.
 */
export default function SubjectsPage() {
  const qc = useQueryClient();

  // Retrieves the available subjects and their loading state.
  const { data: subjects, isLoading } = useSubjects();

  // Retrieves categories used to group questions within subjects.
  const { data: categories } = useCategories();

  // Stores the currently selected subject or category editor.
  const [editor, setEditor] = useState<Editor>(null);

  // Stores the editable taxonomy name and subject description.
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  // Tracks whether an editor save operation is in progress.
  const [busy, setBusy] = useState(false);

  // Stores the subject or category selected for deletion confirmation.
  const [toDelete, setToDelete] = useState<{ kind: "subject" | "category"; id: string; name: string } | null>(null);

  /*
   * Opens the subject or category editor.
   *
   * Initializes the name from the selected record and loads the
   * description when editing a subject.
   */
  function open(e: Editor) {
    setEditor(e);
    setName(e?.item?.name ?? "");
    setDescription(e?.kind === "subject" ? (e.item?.description ?? "") : "");
  }

  /*
   * Creates or updates the currently selected taxonomy record.
   *
   * Subjects are created or updated with their name and description.
   * Categories are created with their parent subject ID or updated
   * using their existing category ID.
   *
   * On success, invalidates both taxonomy queries and closes the editor.
   * API errors are displayed through toast notifications.
   */
  async function save() {
    if (!editor) return;

    setBusy(true);
    try {
      if (editor.kind === "subject") {
        const body = { name, description };
        if (editor.item) await api(`/admin/subjects/${editor.item.id}`, { method: "PUT", body });
        else await api("/admin/subjects", { method: "POST", body });
      } else if (editor.item) {
        await api(`/admin/categories/${editor.item.id}`, { method: "PUT", body: { name } });
      } else {
        await api("/admin/categories", { method: "POST", body: { subject_id: editor.subjectId, name } });
      }

      toast.success("Saved");

      // Refreshes both taxonomy datasets after a successful mutation.
      await Promise.all([qc.invalidateQueries({ queryKey: ["subjects"] }), qc.invalidateQueries({ queryKey: ["categories"] })]);

      setEditor(null);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {/* Displays the taxonomy page heading and subject creation action. */}
      <PageHeader
        title="Subjects & categories"
        description="Organise questions by subject and topic."
        actions={
          <Button onClick={() => open({ kind: "subject", item: null })}>
            <Plus className="size-4" /> Add subject
          </Button>
        }
      />

      {/* Displays loading placeholders while subjects are being retrieved. */}
      {isLoading && <ListSkeleton />}

      {/* Shows guidance when the subject list is empty. */}
      {subjects && subjects.length === 0 && (
        <EmptyState icon={<FolderTree className="size-8" />} title="No subjects yet">
          Create a subject such as Mathematics, then add categories like Algebra or Geometry.
        </EmptyState>
      )}

      {/* Renders the available subjects as individual management cards. */}
      <div className="grid gap-4 md:grid-cols-2">
        {subjects?.map((s) => {
          // Selects the categories associated with the current subject.
          const cats = categories?.filter((c) => c.subject_id === s.id) ?? [];

          return (
            <Card key={s.id}>
              <CardHeader className="flex-row items-start justify-between">
                <div>
                  {/* Displays the subject name and optional description. */}
                  <CardTitle>{s.name}</CardTitle>
                  {s.description && <p className="mt-1 text-sm text-muted-foreground">{s.description}</p>}
                </div>

                {/* Provides subject editing and deletion actions. */}
                <div className="flex gap-1">
                  <Button variant="ghost" size="icon" aria-label={`Edit ${s.name}`} onClick={() => open({ kind: "subject", item: s })}>
                    <Pencil className="size-4" />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={`Delete ${s.name}`} onClick={() => setToDelete({ kind: "subject", id: s.id, name: s.name })}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </CardHeader>

              <CardContent>
                {/* Lists the categories belonging to the current subject. */}
                <ul className="mb-3 flex flex-wrap gap-2">
                  {cats.map((c) => (
                    <li key={c.id} className="group inline-flex items-center gap-1 rounded-full bg-muted py-1 pl-3 pr-1 text-sm">
                      {c.name}

                      {/* Opens the editor for renaming this category. */}
                      <button aria-label={`Rename ${c.name}`} className="rounded-full p-1 text-muted-foreground hover:bg-card cursor-pointer" onClick={() => open({ kind: "category", subjectId: s.id, item: c })}>
                        <Pencil className="size-3" />
                      </button>

                      {/* Opens the deletion confirmation for this category. */}
                      <button aria-label={`Delete ${c.name}`} className="rounded-full p-1 text-muted-foreground hover:bg-card cursor-pointer" onClick={() => setToDelete({ kind: "category", id: c.id, name: c.name })}>
                        <Trash2 className="size-3" />
                      </button>
                    </li>
                  ))}

                  {/* Displays a message when the subject has no categories. */}
                  {cats.length === 0 && <li className="text-sm text-muted-foreground">No categories yet</li>}
                </ul>

                {/* Opens a new category editor associated with this subject. */}
                <Button variant="secondary" size="sm" onClick={() => open({ kind: "category", subjectId: s.id, item: null })}>
                  <Plus className="size-3.5" /> Add category
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Provides a shared dialog for creating and editing taxonomy records. */}
      <Dialog open={!!editor} onOpenChange={(o) => !o && setEditor(null)}>
        <DialogContent title={editor ? `${editor.item ? "Edit" : "Add"} ${editor.kind}` : ""}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            {/* Collects the subject or category name. */}
            <Field label="Name" htmlFor="tx-name">
              <Input id="tx-name" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80} autoFocus />
            </Field>

            {/* Displays the description field only when editing a subject. */}
            {editor?.kind === "subject" && (
              <Field label="Description" htmlFor="tx-desc">
                <Textarea id="tx-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
              </Field>
            )}

            {/* Submits the editor form and displays its saving state. */}
            <div className="flex justify-end">
              <Button type="submit" loading={busy}>
                Save
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirms and executes deletion of the selected subject or category. */}
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={`Delete ${toDelete?.kind}?`}
        description={`"${toDelete?.name}" will be removed. This only works when no questions use it.`}
        confirmLabel="Delete"
        onConfirm={async () => {
          try {
            // Selects the appropriate API endpoint based on the record type.
            await api(`/admin/${toDelete!.kind === "subject" ? "subjects" : "categories"}/${toDelete!.id}`, { method: "DELETE" });
            toast.success("Deleted");

            // Refreshes both taxonomy datasets after successful deletion.
            await Promise.all([qc.invalidateQueries({ queryKey: ["subjects"] }), qc.invalidateQueries({ queryKey: ["categories"] })]);
          } catch (e) {
            toast.error(errorMessage(e));
          }
        }}
      />
    </>
  );
}
