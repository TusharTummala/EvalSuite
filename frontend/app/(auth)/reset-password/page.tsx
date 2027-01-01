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

const schema = z
  .object({ token: z.string().trim().min(10, "Paste your reset token"), password: passwordRule, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords do not match" });
type Values = z.infer<typeof schema>;

function ResetForm() {
  const router = useRouter();
  const params = useSearchParams();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { token: params.get("token") ?? "" } });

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
      <h1 className="text-xl font-semibold">Choose a new password</h1>
      <p className="mb-6 mt-1 text-sm text-muted-foreground">All your active sessions will be signed out.</p>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <Field label="Reset token" htmlFor="token" error={errors.token?.message}>
          <Input id="token" autoComplete="off" aria-invalid={!!errors.token} {...register("token")} />
        </Field>
        <Field label="New password" htmlFor="password" error={errors.password?.message} hint="At least 8 characters with a letter and a digit.">
          <Input id="password" type="password" autoComplete="new-password" aria-invalid={!!errors.password} {...register("password")} />
        </Field>
        <Field label="Confirm password" htmlFor="confirm" error={errors.confirm?.message}>
          <Input id="confirm" type="password" autoComplete="new-password" aria-invalid={!!errors.confirm} {...register("confirm")} />
        </Field>
        <Button type="submit" className="w-full" loading={isSubmitting}>
          Update password
        </Button>
      </form>
      <Link href="/login" className="mt-6 block text-center text-sm text-muted-foreground hover:underline">
        Back to sign in
      </Link>
    </>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetForm />
    </Suspense>
  );
}
