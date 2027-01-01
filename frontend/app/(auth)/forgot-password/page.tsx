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

const schema = z.object({ email: z.string().trim().email("Enter a valid email") });

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState<{ token: string | null } | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });

  async function onSubmit(values: z.infer<typeof schema>) {
    try {
      const res = await api<{ reset_token: string | null }>("/auth/forgot-password", { method: "POST", body: values });
      setSent({ token: res.reset_token });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  if (sent) {
    return (
      <>
        <h1 className="text-xl font-semibold">Check your request</h1>
        <p className="mt-2 text-sm text-muted-foreground">If an account exists for that email, a reset token has been issued. It is valid for 30 minutes.</p>
        {sent.token ? (
          <div className="mt-4 rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm">
            <p className="font-medium text-warning">Development mode</p>
            <p className="mt-1 text-muted-foreground">No email service is configured, so the token is shown here:</p>
            <Link className="mt-2 inline-block font-medium text-primary underline" href={`/reset-password?token=${sent.token}`}>
              Continue to reset your password
            </Link>
          </div>
        ) : (
          <p className="mt-4 text-sm text-muted-foreground">Ask an administrator for your reset token, or to set a new password for you.</p>
        )}
        <Link href="/login" className="mt-6 block text-center text-sm font-medium text-primary hover:underline">
          Back to sign in
        </Link>
      </>
    );
  }

  return (
    <>
      <h1 className="text-xl font-semibold">Forgot your password?</h1>
      <p className="mb-6 mt-1 text-sm text-muted-foreground">Enter your email and we&apos;ll issue a reset token.</p>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <Field label="Email" htmlFor="email" error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register("email")} />
        </Field>
        <Button type="submit" className="w-full" loading={isSubmitting}>
          Request reset
        </Button>
      </form>
      <Link href="/login" className="mt-6 block text-center text-sm text-muted-foreground hover:underline">
        Back to sign in
      </Link>
    </>
  );
}
