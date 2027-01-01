
/*
============================================================================
Login Page
============================================================================

Purpose:
  Provides the sign-in interface for existing EvalSuite users.

Responsibilities:
  - Validate email and password inputs.
  - Authenticate users through the login API.
  - Update the cached authenticated-user data after successful login.
  - Process optional post-login redirect destinations.
  - Restrict redirect destinations to paths beginning with a single slash.
  - Navigate users to their requested page or role-specific dashboard.
  - Display authentication errors.
  - Provide navigation to password recovery and student registration.

============================================================================
*/

"use client";

import Link from "next/link";
import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { api, errorMessage } from "@/lib/api";
import type { User } from "@/types/api";

/*
 * Defines the login form validation rules.
 *
 * The email is trimmed and must have a valid email format.
 * The password must contain at least one character.
 */
const schema = z.object({
  email: z.string().trim().email("Enter a valid email"),
  password: z.string().min(1, "Enter your password"),
});

// Derives the login form value type from the validation schema.
type Values = z.infer<typeof schema>;

/*
 * Renders and manages the login form.
 *
 * Handles form validation, authentication requests, user-cache updates,
 * redirect destination selection, and error notifications.
 */
function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();

  // Initializes the login form with schema-based validation.
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  /*
   * Submits the validated credentials to the authentication API.
   *
   * On success, stores the authenticated user in the React Query cache.
   * Uses the optional "next" query parameter when it passes the path check;
   * otherwise, redirects according to the authenticated user's role.
   * On failure, displays the corresponding API error.
   */
  async function onSubmit(values: Values) {
    try {
      const { user } = await api<{ user: User }>("/auth/login", { method: "POST", body: values });
      qc.setQueryData(["me"], user);

      // Accepts only redirect values beginning with "/" but not "//".
      const next = params.get("next");
      const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : null;

      // Redirects to the requested path or the dashboard for the user's role.
      router.push(safeNext ?? (user.role === "admin" ? "/admin" : "/student"));
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <>
      {/* Introduces the login form. */}
      <h1 className="text-xl font-semibold">Welcome back</h1>
      <p className="mb-6 mt-1 text-sm text-muted-foreground">Sign in to continue to EvalSuite.</p>

      {/* Submits credentials through React Hook Form with native validation disabled. */}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {/* Collects the account email address. */}
        <Field label="Email" htmlFor="email" error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register("email")} />
        </Field>

        {/* Collects the account password. */}
        <Field label="Password" htmlFor="password" error={errors.password?.message}>
          <Input id="password" type="password" autoComplete="current-password" aria-invalid={!!errors.password} {...register("password")} />
        </Field>

        {/* Provides navigation to the password-recovery page. */}
        <div className="text-right text-sm">
          <Link href="/forgot-password" className="text-primary hover:underline">
            Forgot password?
          </Link>
        </div>

        {/* Disables the submit action and displays its loading state while authenticating. */}
        <Button type="submit" className="w-full" loading={isSubmitting}>
          Sign in
        </Button>
      </form>

      {/* Provides navigation to student account registration. */}
      <p className="mt-6 text-center text-sm text-muted-foreground">
        New student?{" "}
        <Link href="/register" className="font-medium text-primary hover:underline">
          Create an account
        </Link>
      </p>
    </>
  );
}

/*
 * Exposes the login page.
 *
 * Wraps LoginForm in Suspense because useSearchParams reads URL state
 * that may require the surrounding Suspense boundary during rendering.
 */
export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
