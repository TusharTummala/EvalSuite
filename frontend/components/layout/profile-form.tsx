"use client";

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

const profileSchema = z.object({ name: z.string().trim().min(2, "Enter your name").max(80) });
const passwordSchema = z
  .object({ current_password: z.string().min(1, "Enter your current password"), new_password: passwordRule, confirm: z.string() })
  .refine((v) => v.new_password === v.confirm, { path: ["confirm"], message: "Passwords do not match" });

/** FR-08: update own profile and password; also sign out other devices. */
export function ProfileForm() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const router = useRouter();

  const profile = useForm<z.infer<typeof profileSchema>>({ resolver: zodResolver(profileSchema), values: { name: me?.name ?? "" } });
  const password = useForm<z.infer<typeof passwordSchema>>({ resolver: zodResolver(passwordSchema) });

  return (
    <>
      <PageHeader title="Profile" description="Manage your account details and password." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Account</CardTitle>
            <CardDescription>{me?.email}</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-4"
              noValidate
              onSubmit={profile.handleSubmit(async (v) => {
                try {
                  const res = await api<{ user: typeof me }>("/auth/profile", { method: "PUT", body: v });
                  qc.setQueryData(["me"], res.user);
                  toast.success("Profile updated");
                  router.refresh();
                } catch (e) {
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

        <Card>
          <CardHeader>
            <CardTitle>Password & sessions</CardTitle>
            <CardDescription>Changing your password signs you out on other devices.</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-4"
              noValidate
              onSubmit={password.handleSubmit(async ({ current_password, new_password }) => {
                try {
                  await api("/auth/password", { method: "PUT", body: { current_password, new_password } });
                  toast.success("Password changed");
                  password.reset();
                } catch (e) {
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
                      const r = await api<{ revoked_sessions: number }>("/auth/sessions/revoke-all", { method: "POST" });
                      toast.success(`Signed out of ${r.revoked_sessions} other session(s)`);
                    } catch (e) {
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
