
/*
============================================================================
Student Management
============================================================================

Purpose:
  Provides administrators with an interface for managing student accounts.

Responsibilities:
  - Retrieve and display paginated student records.
  - Search students by name or email using debounced input.
  - Filter students by active or disabled status.
  - Create student accounts with temporary passwords.
  - Edit student names and email addresses.
  - Set new passwords for existing students.
  - Enable or disable student accounts.
  - Validate form inputs using Zod schemas.
  - Refresh student queries after successful account mutations.
  - Display loading states, empty states, and API errors.
  - Provide pagination for student records.

============================================================================
*/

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

/*
 * Defines validation rules for creating a student account.
 *
 * Requires a trimmed name between 2 and 80 characters, a valid
 * trimmed email address, and a password satisfying the shared
 * password validation rule.
 */
const createSchema = z.object({ name: z.string().trim().min(2).max(80), email: z.string().trim().email(), password: passwordRule });

/*
 * Defines validation rules for updating student profile details.
 *
 * Requires a trimmed name between 2 and 80 characters and a valid
 * trimmed email address. Password changes are handled separately.
 */
const editSchema = z.object({ name: z.string().trim().min(2).max(80), email: z.string().trim().email() });

/*
 * Defines validation rules for administrator-initiated password changes.
 */
const pwSchema = z.object({ password: passwordRule });

/*
 * Provides the student creation dialog.
 *
 * Validates account details, submits a creation request, refreshes
 * the student list, resets the form, and closes the dialog on success.
 */
function CreateDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();

  // Initializes the student creation form with schema-based validation.
  const f = useForm<z.infer<typeof createSchema>>({ resolver: zodResolver(createSchema) });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Add student" description="Create an account the student can sign in with.">
        <form
          className="space-y-4"
          noValidate
          onSubmit={f.handleSubmit(async (v) => {
            try {
              // Creates a student account using the validated form values.
              await api("/admin/students", { method: "POST", body: v });
              toast.success("Student created");

              // Refreshes the student list after successful account creation.
              qc.invalidateQueries({ queryKey: ["students"] });

              // Clears the form and closes the creation dialog.
              f.reset();
              onOpenChange(false);
            } catch (e) {
              toast.error(errorMessage(e));
            }
          })}
        >
          {/* Collects the student's full name. */}
          <Field label="Full name" htmlFor="c-name" error={f.formState.errors.name?.message}>
            <Input id="c-name" {...f.register("name")} />
          </Field>

          {/* Collects the student's email address. */}
          <Field label="Email" htmlFor="c-email" error={f.formState.errors.email?.message}>
            <Input id="c-email" type="email" {...f.register("email")} />
          </Field>

          {/* Collects the initial password assigned to the student. */}
          <Field label="Temporary password" htmlFor="c-pw" error={f.formState.errors.password?.message} hint="At least 8 characters with a letter and a digit.">
            <Input id="c-pw" type="text" autoComplete="off" {...f.register("password")} />
          </Field>

          {/* Submits the creation request and displays its loading state. */}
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

/*
 * Provides the student profile editing dialog.
 *
 * Initializes the form from the selected student record and submits
 * updated name and email values to the administration API.
 */
function EditDialog({ student, onClose }: { student: User | null; onClose: () => void }) {
  const qc = useQueryClient();

  // Initializes form values from the selected student.
  const f = useForm<z.infer<typeof editSchema>>({ resolver: zodResolver(editSchema), values: { name: student?.name ?? "", email: student?.email ?? "" } });

  return (
    <Dialog open={!!student} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Edit student">
        <form
          className="space-y-4"
          noValidate
          onSubmit={f.handleSubmit(async (v) => {
            try {
              // Updates the selected student's profile details.
              await api(`/admin/students/${student!.id}`, { method: "PUT", body: v });
              toast.success("Student updated");

              // Refreshes student records to reflect the updated profile.
              qc.invalidateQueries({ queryKey: ["students"] });
              onClose();
            } catch (e) {
              toast.error(errorMessage(e));
            }
          })}
        >
          {/* Allows the administrator to update the student's name. */}
          <Field label="Full name" htmlFor="e-name" error={f.formState.errors.name?.message}>
            <Input id="e-name" {...f.register("name")} />
          </Field>

          {/* Allows the administrator to update the student's email address. */}
          <Field label="Email" htmlFor="e-email" error={f.formState.errors.email?.message}>
            <Input id="e-email" type="email" {...f.register("email")} />
          </Field>

          {/* Submits the profile update and displays its loading state. */}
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

/*
 * Provides the administrator-initiated password update dialog.
 *
 * Submits a new password for the selected student. On success,
 * displays a confirmation, resets the form, and closes the dialog.
 */
function PasswordDialog({ student, onClose }: { student: User | null; onClose: () => void }) {
  // Initializes the password form with the shared password validation rule.
  const f = useForm<z.infer<typeof pwSchema>>({ resolver: zodResolver(pwSchema) });

  return (
    <Dialog open={!!student} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Set new password" description={`${student?.name ?? ""} will be signed out everywhere.`}>
        <form
          className="space-y-4"
          noValidate
          onSubmit={f.handleSubmit(async (v) => {
            try {
              // Sends the new password for the selected student.
              await api(`/admin/students/${student!.id}/password`, { method: "POST", body: v });
              toast.success("Password updated");

              // Clears the password form and closes the dialog.
              f.reset();
              onClose();
            } catch (e) {
              toast.error(errorMessage(e));
            }
          })}
        >
          {/* Collects the replacement password. */}
          <Field label="New password" htmlFor="p-pw" error={f.formState.errors.password?.message}>
            <Input id="p-pw" type="text" autoComplete="off" {...f.register("password")} />
          </Field>

          {/* Submits the password update and displays its loading state. */}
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

/*
 * Renders the administrator student-management page.
 *
 * Coordinates student listing, debounced search, status filtering,
 * pagination, account actions, and the associated management dialogs.
 */
export default function StudentsPage() {
  const qc = useQueryClient();

  // Stores the raw search input and selected account-status filter.
  const [search, setSearch] = useState("");
  const [active, setActive] = useState("");

  // Tracks the current student-list page.
  const [page, setPage] = useState(1);

  // Controls the visibility and selected records for management dialogs.
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [pwFor, setPwFor] = useState<User | null>(null);

  // Delays search updates to reduce unnecessary API requests while typing.
  const q = useDebounce(search);

  /*
   * Retrieves a paginated student list using the current search,
   * status filter, and page number.
   *
   * Retains the previous query data while a new query is loading
   * to reduce unnecessary layout changes during filtering and pagination.
   */
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["students", q, active, page],
    queryFn: () => api<Page<User>>(`/admin/students${qs({ search: q, active, page, limit: 15 })}`),
    placeholderData: (prev) => prev,
  });

  /*
   * Enables or disables a student account.
   *
   * Sends the inverse of the selected student's current active status.
   * Refreshes student queries after success and displays API errors
   * through toast notifications.
   */
  const toggle = useMutation({
    mutationFn: (s: User) => api(`/admin/students/${s.id}`, { method: "PUT", body: { active: !s.active } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["students"] }),
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <>
      {/* Displays the page heading and student creation action. */}
      <PageHeader
        title="Students"
        description="Manage student accounts."
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" /> Add student
          </Button>
        }
      />

      {/* Provides student search and account-status filtering controls. */}
      <div className="mb-4 flex flex-wrap gap-2">
        {/* Searches students by name or email using debounced input. */}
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

        {/* Filters the list by active status and resets pagination on change. */}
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

      {/* Displays API errors with an option to retry the current query. */}
      {error && <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />}

      {/* Displays loading, empty, or populated student-list states. */}
      {isLoading ? (
        <ListSkeleton />
      ) : data && data.items.length === 0 ? (
        <EmptyState icon={<Users className="size-8" />} title="No students found">
          Students can register themselves, or you can add them here.
        </EmptyState>
      ) : (
        data && (
          <>
            {/* Displays student records and their available management actions. */}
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
                    {/* Displays the student's account details. */}
                    <Td className="font-medium">{s.name}</Td>
                    <Td className="text-muted-foreground">{s.email}</Td>

                    {/* Indicates whether the student account is active. */}
                    <Td>
                      <Badge tone={s.active ? "success" : "neutral"}>{s.active ? "Active" : "Disabled"}</Badge>
                    </Td>

                    {/* Displays the account creation date. */}
                    <Td className="text-muted-foreground">{formatDate(s.created_at)}</Td>

                    {/* Provides profile editing, password update, and status toggle actions. */}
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

            {/* Provides navigation between pages of student records. */}
            <Pagination page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
          </>
        )
      )}

      {/* Renders the student creation dialog. */}
      <CreateDialog open={creating} onOpenChange={setCreating} />

      {/* Renders the profile editing dialog for the selected student. */}
      <EditDialog student={editing} onClose={() => setEditing(null)} />

      {/* Renders the password update dialog for the selected student. */}
      <PasswordDialog student={pwFor} onClose={() => setPwFor(null)} />
    </>
  );
}
