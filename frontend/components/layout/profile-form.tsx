
"use client";

/*
============================================================================
Profile Form
============================================================================

Purpose:
  Provides authenticated users with controls to manage their profile,
  change their password, and revoke other active sessions.

Responsibilities:
  - Retrieve the current user's account information.
  - Validate and submit profile updates.
  - Validate password changes and password confirmation.
  - Synchronize updated profile data with the React Query cache.
  - Allow users to revoke other active sessions.
  - Display success and error notifications.

============================================================================
*/

import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PageHeader } from "./page-header";
import { api, errorMessage } from "@/lib/api";
import { passwordRule } from "@/lib/validation";
import { useMe } from "@/hooks/use-auth";

/*
============================================================================
Form Validation Schemas
============================================================================
*/

/*
 * Validates profile update data.
 *
 * Trims the supplied name and requires it to contain between
 * 2 and 80 characters.
 */
const profileSchema = z.object({ name: z.string().trim().min(2, "Enter your name").max(80) });

/*
 * Validates password change data.
 *
 * Requires a non-empty current password, applies the shared password
 * validation rule to the new password, and verifies that the confirmation
 * matches the new password.
 */
const passwordSchema = z
  .object({ current_password: z.string().min(1, "Enter your current password"), new_password: passwordRule, confirm: z.string() })
  .refine((v) => v.new_password === v.confirm, { path: ["confirm"], message: "Passwords do not match" });

/*
============================================================================
Profile Management Component
============================================================================
*/

/*
 * FR-08: Renders the account management interface.
 *
 * Supports updating the authenticated user's profile, changing the
 * account password, and revoking other active sessions.
 */
export function ProfileForm() {
  // Retrieves the current user's account information.
  const { data: me } = useMe();

  // Provides access to the React Query cache.
  const qc = useQueryClient();

  // Provides navigation and page refresh functionality.
  const router = useRouter();

  // Initializes the profile form with the current user's name.
  // The values option keeps the form synchronized with the supplied user data.
  const profile = useForm<z.infer<typeof profileSchema>>({ resolver: zodResolver(profileSchema), values: { name: me?.name ?? "" } });

  // Initializes the password form using the password validation schema.
  const password = useForm<z.infer<typeof passwordSchema>>({ resolver: zodResolver(passwordSchema) });

  return (
    <>
      {/* Displays the profile page heading and description. */}
      <PageHeader title="Profile" description="Manage your account details and password." />
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Account profile update section. */}
        <Card>
          <CardHeader>
            <CardTitle>Account</CardTitle>
            {/* Displays the email address associated with the account. */}
            <CardDescription>{me?.email}</CardDescription>
          </CardHeader>
          <CardContent>
            {/* Validates and submits changes to the user's profile. */}
            <form
              className="space-y-4"
              noValidate
              onSubmit={profile.handleSubmit(async (v) => {
                try {
                  // Sends the updated profile information to the backend.
                  const res = await api<{ user: typeof me }>("/auth/profile", { method: "PUT", body: v });

                  // Updates the cached current-user information with the API response.
                  qc.setQueryData(["me"], res.user);

                  toast.success("Profile updated");

                  // Refreshes the current route after the profile update.
                  router.refresh();
                } catch (e) {
                  // Displays the error returned by the API or network layer.
                  toast.error(errorMessage(e));
                }
              })}
            >
              <Field label="Full name" htmlFor="pname" error={profile.formState.errors.name?.message}>
                <Input id="pname" {...profile.register("name")} />
              </Field>
              <Button type="submit" loading={profile.formState.isSubmitting}>
                Save changes
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Password management and session revocation section. */}
        <Card>
          <CardHeader>
            <CardTitle>Password & sessions</CardTitle>
            <CardDescription>Changing your password signs you out on other devices.</CardDescription>
          </CardHeader>
          <CardContent>
            {/* Validates and submits password change requests. */}
            <form
              className="space-y-4"
              noValidate
              onSubmit={password.handleSubmit(async ({ current_password, new_password }) => {
                try {
                  // Sends the current and new passwords to the backend.
                  await api("/auth/password", { method: "PUT", body: { current_password, new_password } });

                  toast.success("Password changed");

                  // Clears the password fields and resets the form state.
                  password.reset();
                } catch (e) {
                  // Displays the password update error.
                  toast.error(errorMessage(e));
                }
              })}
            >
              <Field label="Current password" htmlFor="cur" error={password.formState.errors.current_password?.message}>
                <Input id="cur" type="password" autoComplete="current-password" {...password.register("current_password")} />
              </Field>
              <Field label="New password" htmlFor="new" error={password.formState.errors.new_password?.message}>
                <Input id="new" type="password" autoComplete="new-password" {...password.register("new_password")} />
              </Field>
              <Field label="Confirm new password" htmlFor="conf" error={password.formState.errors.confirm?.message}>
                <Input id="conf" type="password" autoComplete="new-password" {...password.register("confirm")} />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" loading={password.formState.isSubmitting}>
                  Change password
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={async () => {
                    try {
                      // Requests revocation of all other active sessions.
                      const r = await api<{ revoked_sessions: number }>("/auth/sessions/revoke-all", { method: "POST" });

                      // Reports the number of sessions revoked by the backend.
                      toast.success(`Signed out of ${r.revoked_sessions} other session(s)`);
                    } catch (e) {
                      // Displays an error if session revocation fails.
                      toast.error(errorMessage(e));
                    }
                  }}
                >
                  Sign out other devices
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
