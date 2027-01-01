
/*
============================================================================
Student Registration Page
============================================================================

Purpose:
  Provides the interface for creating a new student account.

Responsibilities:
  - Validate registration details before submission.
  - Enforce name, email, and password requirements.
  - Verify that the password confirmation matches.
  - Submit registration details to the authentication API.
  - Update the cached authenticated-user data after registration.
  - Display success and error notifications.
  - Navigate newly registered students to their dashboard.

============================================================================
*/

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { api, errorMessage } from "@/lib/api";
import { passwordRule } from "@/lib/validation";
import type { User } from "@/types/api";

/*
 * Defines the registration form validation rules.
 *
 * The name is trimmed and must contain between 2 and 80 characters.
 * The email is trimmed and must have a valid email format.
 * The password must satisfy the shared password validation rule.
 * The confirmation field must match the password.
 */
const schema = z
  .object({
    name: z.string().trim().min(2, "Enter your full name").max(80),
    email: z.string().trim().email("Enter a valid email"),
    password: passwordRule,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords do not match" });

// Derives the registration form value type from the validation schema.
type Values = z.infer<typeof schema>;

/*
 * Renders and manages the student registration page.
 *
 * Handles form validation, account creation, authenticated-user cache
 * updates, notifications, and navigation after successful registration.
 */
export default function RegisterPage() {
  const router = useRouter();
  const qc = useQueryClient();

  // Initializes the registration form with schema-based validation.
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  /*
   * Submits the validated registration details to the authentication API.
   *
   * On success, stores the returned user in the React Query cache,
   * displays a welcome notification, and navigates to the student dashboard.
   * On failure, displays the corresponding API error.
   */
  async function onSubmit({ name, email, password }: Values) {
    try {
      const { user } = await api<{ user: User }>("/auth/register", { method: "POST", body: { name, email, password } });
      qc.setQueryData(["me"], user);
      toast.success("Account created. Welcome!");
      router.push("/student");
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <>
      {/* Introduces the student registration form. */}
      <h1 className="text-xl font-semibold">Create your student account</h1>
      <p className="mb-6 mt-1 text-sm text-muted-foreground">Register to see the examinations available to you.</p>

      {/* Submits registration data through React Hook Form with native validation disabled. */}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {/* Collects the student's full name. */}
        <Field label="Full name" htmlFor="name" error={errors.name?.message}>
          <Input id="name" autoComplete="name" aria-invalid={!!errors.name} {...register("name")} />
        </Field>

        {/* Collects the student's email address. */}
        <Field label="Email" htmlFor="email" error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register("email")} />
        </Field>

        {/* Collects the account password and displays its requirements. */}
        <Field label="Password" htmlFor="password" error={errors.password?.message} hint="At least 8 characters with a letter and a digit.">
          <Input id="password" type="password" autoComplete="new-password" aria-invalid={!!errors.password} {...register("password")} />
        </Field>

        {/* Requires the student to confirm the chosen password. */}
        <Field label="Confirm password" htmlFor="confirm" error={errors.confirm?.message}>
          <Input id="confirm" type="password" autoComplete="new-password" aria-invalid={!!errors.confirm} {...register("confirm")} />
        </Field>

        {/* Disables the submit action and displays its loading state while submitting. */}
        <Button type="submit" className="w-full" loading={isSubmitting}>
          Create account
        </Button>
      </form>

      {/* Provides navigation to the existing-user login page. */}
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Already registered?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
