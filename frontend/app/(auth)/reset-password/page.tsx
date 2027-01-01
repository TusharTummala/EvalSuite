
/*
============================================================================
Password Reset Page
============================================================================

Purpose:
  Provides the interface for resetting an account password using
  a valid password-reset token.

Responsibilities:
  - Read an optional reset token from the URL query parameters.
  - Validate the reset token and new password fields.
  - Ensure the confirmation password matches the new password.
  - Submit password-reset requests to the authentication API.
  - Display success and error notifications.
  - Redirect users to the login page after a successful reset.
  - Provide navigation back to the sign-in page.

============================================================================
*/

"use client";

import Link from "next/link";
import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { api, errorMessage } from "@/lib/api";
import { passwordRule } from "@/lib/validation";

/*
 * Defines the password-reset form validation rules.
 *
 * The reset token must contain at least 10 non-whitespace characters.
 * The password must satisfy the shared password validation rule.
 * The confirmation field must match the new password.
 */
const schema = z
  .object({ token: z.string().trim().min(10, "Paste your reset token"), password: passwordRule, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords do not match" });

// Derives the form value type directly from the validation schema.
type Values = z.infer<typeof schema>;

/*
 * Renders and manages the password-reset form.
 *
 * Reads the optional reset token from the URL and initializes the form.
 * Handles validation, API submission, notifications, and navigation.
 */
function ResetForm() {
  const router = useRouter();
  const params = useSearchParams();

  // Initializes the form with schema-based validation and the URL token.
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { token: params.get("token") ?? "" } });

  /*
   * Submits the validated reset token and new password.
   *
   * On success, displays a confirmation notification and navigates
   * to the login page. On failure, displays the corresponding API error.
   */
  async function onSubmit({ token, password }: Values) {
    try {
      await api("/auth/reset-password", { method: "POST", body: { token, password } });
      toast.success("Password updated. Please sign in.");
      router.push("/login");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <>
      {/* Introduces the password-reset form. */}
      <h1 className="text-xl font-semibold">Choose a new password</h1>
      <p className="mb-6 mt-1 text-sm text-muted-foreground">All your active sessions will be signed out.</p>

      {/* Submits the form through React Hook Form with native validation disabled. */}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {/* Accepts the password-reset token, optionally populated from the URL. */}
        <Field label="Reset token" htmlFor="token" error={errors.token?.message}>
          <Input id="token" autoComplete="off" aria-invalid={!!errors.token} {...register("token")} />
        </Field>

        {/* Accepts the new password and displays the password requirements. */}
        <Field label="New password" htmlFor="password" error={errors.password?.message} hint="At least 8 characters with a letter and a digit.">
          <Input id="password" type="password" autoComplete="new-password" aria-invalid={!!errors.password} {...register("password")} />
        </Field>

        {/* Requires the user to confirm the new password. */}
        <Field label="Confirm password" htmlFor="confirm" error={errors.confirm?.message}>
          <Input id="confirm" type="password" autoComplete="new-password" aria-invalid={!!errors.confirm} {...register("confirm")} />
        </Field>

        {/* Disables the submit action and displays its loading state while submitting. */}
        <Button type="submit" className="w-full" loading={isSubmitting}>
          Update password
        </Button>
      </form>

      {/* Provides navigation back to the login page. */}
      <Link href="/login" className="mt-6 block text-center text-sm text-muted-foreground hover:underline">
        Back to sign in
      </Link>
    </>
  );
}

/*
 * Exposes the password-reset page.
 *
 * Wraps ResetForm in Suspense because useSearchParams reads URL state
 * that may require the surrounding Suspense boundary during rendering.
 */
export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetForm />
    </Suspense>
  );
}
