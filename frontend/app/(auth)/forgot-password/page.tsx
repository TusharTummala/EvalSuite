
/*
============================================================================
Forgot Password Page
============================================================================

Purpose:
  Provides the password-recovery interface for users who cannot access
  their EvalSuite accounts.

Responsibilities:
  - Validate the email address before submitting a recovery request.
  - Request a password-reset token from the authentication API.
  - Display a confirmation message after a successful request.
  - Show the reset token and continuation link when returned by the API.
  - Provide guidance when no reset token is returned.
  - Display API errors through toast notifications.
  - Provide navigation back to the login page.

============================================================================
*/

"use client";

import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { api, errorMessage } from "@/lib/api";

/*
 * Defines the password-recovery form validation rules.
 *
 * The email address is trimmed and must have a valid email format.
 */
const schema = z.object({ email: z.string().trim().email("Enter a valid email") });

/*
 * Renders and manages the password-recovery page.
 *
 * Handles email validation, reset-token requests, response state,
 * and conditional rendering of the recovery confirmation.
 */
export default function ForgotPasswordPage() {
  // Stores the successful recovery response, including an optional reset token.
  const [sent, setSent] = useState<{ token: string | null } | null>(null);

  // Initializes the email form with schema-based validation.
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });

  /*
   * Requests a password-reset token for the submitted email address.
   *
   * Stores the returned token, which may be null, to display the
   * appropriate recovery instructions. API failures are shown as
   * toast notifications.
   */
  async function onSubmit(values: z.infer<typeof schema>) {
    try {
      const res = await api<{ reset_token: string | null }>("/auth/forgot-password", { method: "POST", body: values });
      setSent({ token: res.reset_token });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  // Displays the recovery confirmation after a successful API response.
  if (sent) {
    return (
      <>
        {/* Confirms that the recovery request was processed. */}
        <h1 className="text-xl font-semibold">Check your request</h1>
        <p className="mt-2 text-sm text-muted-foreground">If an account exists for that email, a reset token has been issued. It is valid for 30 minutes.</p>

        {/* Displays the reset link when the API returns a token. */}
        {sent.token ? (
          <div className="mt-4 rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm">
            <p className="font-medium text-warning">Development mode</p>
            <p className="mt-1 text-muted-foreground">No email service is configured, so the token is shown here:</p>
            <Link className="mt-2 inline-block font-medium text-primary underline" href={`/reset-password?token=${sent.token}`}>
              Continue to reset your password
            </Link>
          </div>
        ) : (
          /* Provides alternative recovery instructions when no token is returned. */
          <p className="mt-4 text-sm text-muted-foreground">Ask an administrator for your reset token, or to set a new password for you.</p>
        )}

        {/* Provides navigation back to the login page. */}
        <Link href="/login" className="mt-6 block text-center text-sm font-medium text-primary hover:underline">
          Back to sign in
        </Link>
      </>
    );
  }

  // Displays the email submission form before a recovery request succeeds.
  return (
    <>
      {/* Introduces the password-recovery process. */}
      <h1 className="text-xl font-semibold">Forgot your password?</h1>
      <p className="mb-6 mt-1 text-sm text-muted-foreground">Enter your email and we&apos;ll issue a reset token.</p>

      {/* Submits the recovery request through React Hook Form with native validation disabled. */}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {/* Collects the email address associated with the account. */}
        <Field label="Email" htmlFor="email" error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register("email")} />
        </Field>

        {/* Disables the submit action and displays its loading state while requesting a token. */}
        <Button type="submit" className="w-full" loading={isSubmitting}>
          Request reset
        </Button>
      </form>

      {/* Provides navigation back to the login page. */}
      <Link href="/login" className="mt-6 block text-center text-sm text-muted-foreground hover:underline">
        Back to sign in
      </Link>
    </>
  );
}
