"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { KeyRound, Pencil, Plus, Search, UserX, UserCheck, Users } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { ListSkeleton } from "@/components/ui/skeleton";
import { Table, Td, Th } from "@/components/ui/table";
import { useDebounce } from "@/hooks/use-debounce";
import { api, errorMessage, qs } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { passwordRule } from "@/lib/validation";
import type { Page, User } from "@/types/api";

const createSchema = z.object({ name: z.string().trim().min(2).max(80), email: z.string().trim().email(), password: passwordRule });
const editSchema = z.object({ name: z.string().trim().min(2).max(80), email: z.string().trim().email() });
const pwSchema = z.object({ password: passwordRule });

function CreateDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const f = useForm<z.infer<typeof createSchema>>({ resolver: zodResolver(createSchema) });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Add student" description="Create an account the student can sign in with.">
        <form
          className="space-y-4"
          noValidate
          onSubmit={f.handleSubmit(async (v) => {
            try {
              await api("/admin/students", { method: "POST", body: v });
              toast.success("Student created");
              qc.invalidateQueries({ queryKey: ["students"] });
              f.reset();
              onOpenChange(false);
            } catch (e) {
              toast.error(errorMessage(e));
            }
          })}
        >
          <Field label="Full name" htmlFor="c-name" error={f.formState.errors.name?.message}>
            <Input id="c-name" {...f.register("name")} />
          </Field>
          <Field label="Email" htmlFor="c-email" error={f.formState.errors.email?.message}>
            <Input id="c-email" type="email" {...f.register("email")} />
          </Field>
          <Field label="Temporary password" htmlFor="c-pw" error={f.formState.errors.password?.message} hint="At least 8 characters with a letter and a digit.">
            <Input id="c-pw" type="text" autoComplete="off" {...f.register("password")} />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" loading={f.formState.isSubmitting}>
              Create student
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditDialog({ student, onClose }: { student: User | null; onClose: () => void }) {
  const qc = useQueryClient();
  const f = useForm<z.infer<typeof editSchema>>({ resolver: zodResolver(editSchema), values: { name: student?.name ?? "", email: student?.email ?? "" } });
  return (
    <Dialog open={!!student} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Edit student">
        <form
          className="space-y-4"
          noValidate
          onSubmit={f.handleSubmit(async (v) => {
            try {
              await api(`/admin/students/${student!.id}`, { method: "PUT", body: v });
              toast.success("Student updated");
              qc.invalidateQueries({ queryKey: ["students"] });
              onClose();
            } catch (e) {
              toast.error(errorMessage(e));
            }
          })}
        >
          <Field label="Full name" htmlFor="e-name" error={f.formState.errors.name?.message}>
            <Input id="e-name" {...f.register("name")} />
          </Field>
          <Field label="Email" htmlFor="e-email" error={f.formState.errors.email?.message}>
            <Input id="e-email" type="email" {...f.register("email")} />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" loading={f.formState.isSubmitting}>
              Save
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PasswordDialog({ student, onClose }: { student: User | null; onClose: () => void }) {
  const f = useForm<z.infer<typeof pwSchema>>({ resolver: zodResolver(pwSchema) });
  return (
    <Dialog open={!!student} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Set new password" description={`${student?.name ?? ""} will be signed out everywhere.`}>
        <form
          className="space-y-4"
          noValidate
          onSubmit={f.handleSubmit(async (v) => {
            try {
              await api(`/admin/students/${student!.id}/password`, { method: "POST", body: v });
              toast.success("Password updated");
              f.reset();
              onClose();
            } catch (e) {
              toast.error(errorMessage(e));
            }
          })}
        >
          <Field label="New password" htmlFor="p-pw" error={f.formState.errors.password?.message}>
            <Input id="p-pw" type="text" autoComplete="off" {...f.register("password")} />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" loading={f.formState.isSubmitting}>
              Update password
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function StudentsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [active, setActive] = useState("");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [pwFor, setPwFor] = useState<User | null>(null);
  const q = useDebounce(search);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["students", q, active, page],
    queryFn: () => api<Page<User>>(`/admin/students${qs({ search: q, active, page, limit: 15 })}`),
    placeholderData: (prev) => prev,
  });

  const toggle = useMutation({
    mutationFn: (s: User) => api(`/admin/students/${s.id}`, { method: "PUT", body: { active: !s.active } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["students"] }),
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <>
      <PageHeader
        title="Students"
        description="Manage student accounts."
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" /> Add student
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" aria-hidden />
          <Input
            aria-label="Search students"
            className="pl-9"
            placeholder="Search by name or email"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <Select
          aria-label="Filter by status"
          className="w-40"
          value={active}
          onChange={(e) => {
            setActive(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All statuses</option>
          <option value="true">Active</option>
          <option value="false">Disabled</option>
        </Select>
      </div>

      {error && <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />}
      {isLoading ? (
        <ListSkeleton />
      ) : data && data.items.length === 0 ? (
        <EmptyState icon={<Users className="size-8" />} title="No students found">
          Students can register themselves, or you can add them here.
        </EmptyState>
      ) : (
        data && (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Name</Th>
                  <Th>Email</Th>
                  <Th>Status</Th>
                  <Th>Joined</Th>
                  <Th className="text-right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((s) => (
                  <tr key={s.id}>
                    <Td className="font-medium">{s.name}</Td>
                    <Td className="text-muted-foreground">{s.email}</Td>
                    <Td>
                      <Badge tone={s.active ? "success" : "neutral"}>{s.active ? "Active" : "Disabled"}</Badge>
                    </Td>
                    <Td className="text-muted-foreground">{formatDate(s.created_at)}</Td>
                    <Td>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" aria-label={`Edit ${s.name}`} onClick={() => setEditing(s)}>
                          <Pencil className="size-4" />
                        </Button>
                        <Button variant="ghost" size="icon" aria-label={`Set password for ${s.name}`} onClick={() => setPwFor(s)}>
                          <KeyRound className="size-4" />
                        </Button>
                        <Button variant="ghost" size="icon" aria-label={s.active ? `Disable ${s.name}` : `Enable ${s.name}`} onClick={() => toggle.mutate(s)}>
                          {s.active ? <UserX className="size-4" /> : <UserCheck className="size-4" />}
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
      <CreateDialog open={creating} onOpenChange={setCreating} />
      <EditDialog student={editing} onClose={() => setEditing(null)} />
      <PasswordDialog student={pwFor} onClose={() => setPwFor(null)} />
    </>
  );
}
