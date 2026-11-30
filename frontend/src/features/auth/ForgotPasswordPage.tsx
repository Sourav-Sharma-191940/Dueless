"use client";

import Link from "next/link";
import { MailCheck } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button, IconTile } from "@/shared/ui/primitives";
import { Field, FormGrid, Input } from "@/shared/ui/form";
import { useForgotPassword } from "./hooks";
import { forgotSchema, type ForgotValues } from "./schemas";
import { AuthCard } from "./components/AuthShell";
import { SampleModeNotice } from "./components/SampleModeNotice";

export function ForgotPasswordPage() {
  const reset = useForgotPassword();
  const {
    register,
    handleSubmit,
    setError,
    getValues,
    formState: { errors },
  } = useForm<ForgotValues>({ resolver: zodResolver(forgotSchema), defaultValues: { email: "" } });

  const backToLogin = (
    <Link href="/login" className="font-semibold">
      Back to sign in
    </Link>
  );

  if (reset.isSuccess) {
    return (
      <AuthCard
        title="Check your email"
        subtitle={`If an account exists for ${getValues("email")}, we've sent a link to reset your password.`}
        footer={backToLogin}
      >
        <IconTile size="lg" tone="emerald">
          <MailCheck size="1.375rem" />
        </IconTile>
        <SampleModeNotice>Sample mode: no email is actually sent.</SampleModeNotice>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Reset your password"
      subtitle="Enter your email and we'll send you a reset link."
      footer={backToLogin}
    >
      <form
        onSubmit={handleSubmit(({ email }) =>
          reset.mutate(email, {
            onError: (error) => setError("root", { message: error.message || "Couldn't send the link. Try again." }),
          }),
        )}
        noValidate
      >
        <FormGrid>
          <Field label="Email" required error={errors.email?.message}>
            <Input
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              invalid={!!errors.email}
              {...register("email")}
            />
          </Field>
          {errors.root && (
            <p role="alert" className="rounded-sm bg-destructive-soft p-2.5 text-2xs text-destructive">
              {errors.root.message}
            </p>
          )}
          <Button type="submit" disabled={reset.isPending} className="w-full">
            {reset.isPending ? "Sending..." : "Send reset link"}
          </Button>
        </FormGrid>
      </form>
    </AuthCard>
  );
}
