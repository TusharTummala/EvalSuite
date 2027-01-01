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

type Editor = { kind: "subject"; item: Subject | null } | { kind: "category"; subjectId: string; item: Category | null } | null;

export default function SubjectsPage() {
  const qc = useQueryClient();
  const { data: subjects, isLoading } = useSubjects();
  const { data: categories } = useCategories();
  const [editor, setEditor] = useState<Editor>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [toDelete, setToDelete] = useState<{ kind: "subject" | "category"; id: string; name: string } | null>(null);

  function open(e: Editor) {
    setEditor(e);
    setName(e?.item?.name ?? "");
    setDescription(e?.kind === "subject" ? (e.item?.description ?? "") : "");
  }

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
      <PageHeader
        title="Subjects & categories"
        description="Organise questions by subject and topic."
        actions={
          <Button onClick={() => open({ kind: "subject", item: null })}>
            <Plus className="size-4" /> Add subject
          </Button>
        }
      />
      {isLoading && <ListSkeleton />}
      {subjects && subjects.length === 0 && (
        <EmptyState icon={<FolderTree className="size-8" />} title="No subjects yet">
          Create a subject such as Mathematics, then add categories like Algebra or Geometry.
        </EmptyState>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {subjects?.map((s) => {
          const cats = categories?.filter((c) => c.subject_id === s.id) ?? [];
          return (
            <Card key={s.id}>
              <CardHeader className="flex-row items-start justify-between">
                <div>
                  <CardTitle>{s.name}</CardTitle>
                  {s.description && <p className="mt-1 text-sm text-muted-foreground">{s.description}</p>}
                </div>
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
                <ul className="mb-3 flex flex-wrap gap-2">
                  {cats.map((c) => (
                    <li key={c.id} className="group inline-flex items-center gap-1 rounded-full bg-muted py-1 pl-3 pr-1 text-sm">
                      {c.name}
                      <button aria-label={`Rename ${c.name}`} className="rounded-full p-1 text-muted-foreground hover:bg-card cursor-pointer" onClick={() => open({ kind: "category", subjectId: s.id, item: c })}>
                        <Pencil className="size-3" />
                      </button>
                      <button aria-label={`Delete ${c.name}`} className="rounded-full p-1 text-muted-foreground hover:bg-card cursor-pointer" onClick={() => setToDelete({ kind: "category", id: c.id, name: c.name })}>
                        <Trash2 className="size-3" />
                      </button>
                    </li>
                  ))}
                  {cats.length === 0 && <li className="text-sm text-muted-foreground">No categories yet</li>}
                </ul>
                <Button variant="secondary" size="sm" onClick={() => open({ kind: "category", subjectId: s.id, item: null })}>
                  <Plus className="size-3.5" /> Add category
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Dialog open={!!editor} onOpenChange={(o) => !o && setEditor(null)}>
        <DialogContent title={editor ? `${editor.item ? "Edit" : "Add"} ${editor.kind}` : ""}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <Field label="Name" htmlFor="tx-name">
              <Input id="tx-name" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80} autoFocus />
            </Field>
            {editor?.kind === "subject" && (
              <Field label="Description" htmlFor="tx-desc">
                <Textarea id="tx-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
              </Field>
            )}
            <div className="flex justify-end">
              <Button type="submit" loading={busy}>
                Save
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={`Delete ${toDelete?.kind}?`}
        description={`"${toDelete?.name}" will be removed. This only works when no questions use it.`}
        confirmLabel="Delete"
        onConfirm={async () => {
          try {
            await api(`/admin/${toDelete!.kind === "subject" ? "subjects" : "categories"}/${toDelete!.id}`, { method: "DELETE" });
            toast.success("Deleted");
            await Promise.all([qc.invalidateQueries({ queryKey: ["subjects"] }), qc.invalidateQueries({ queryKey: ["categories"] })]);
          } catch (e) {
            toast.error(errorMessage(e));
          }
        }}
      />
    </>
  );
}
