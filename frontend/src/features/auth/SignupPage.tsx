"use client";

import Link from "next/link";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/shared/ui/primitives";
import { CheckTile, Field, FormGrid, Input, PasswordInput } from "@/shared/ui/form";
import { useSignup } from "./hooks";
import { signupSchema, type SignupValues } from "./schemas";
import { AuthCard } from "./components/AuthShell";
import { GoogleButton, OrDivider } from "./components/GoogleButton";
import { PasswordStrength } from "./components/PasswordStrength";
import { SampleModeNotice } from "./components/SampleModeNotice";
import { currentNextPath } from "./next-path";

export function SignupPage() {
  const signup = useSignup();
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    control,
    formState: { errors },
  } = useForm<SignupValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: { name: "", email: "", password: "", confirmPassword: "", terms: false },
  });

  const password = useWatch({ control, name: "password" });
  const terms = useWatch({ control, name: "terms" });

  const onSubmit = ({ name, email, password }: SignupValues) =>
    signup.mutate(
      { name, email, password },
      {
        onError: (error) =>
          setError("root", { message: error.message || "Couldn't create your account. Try again." }),
      },
    );

  return (
    <AuthCard
      title="Create your account"
      subtitle="Track expenses, loans, bills and documents in one place."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="font-semibold">
            Sign in
          </Link>
        </>
      }
    >
      <GoogleButton next={currentNextPath()} label="Sign up with Google" />
      <OrDivider />
      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <FormGrid>
          <Field label="Full name" required error={errors.name?.message}>
            <Input autoComplete="name" placeholder="Your name" invalid={!!errors.name} {...register("name")} />
          </Field>
          <Field label="Email" required error={errors.email?.message}>
            <Input
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              invalid={!!errors.email}
              {...register("email")}
            />
          </Field>
          <Field
            label="Password"
            required
            error={errors.password?.message}
            hint="At least 8 characters, with a letter and a number."
          >
            <PasswordInput
              autoComplete="new-password"
              placeholder="Create a password"
              invalid={!!errors.password}
              {...register("password")}
            />
          </Field>
          <PasswordStrength password={password} />
          <Field label="Confirm password" required error={errors.confirmPassword?.message}>
            <PasswordInput
              autoComplete="new-password"
              placeholder="Repeat your password"
              invalid={!!errors.confirmPassword}
              {...register("confirmPassword")}
            />
          </Field>
          <div className="grid gap-1.5">
            <CheckTile
              title="I agree to the Terms and Privacy Policy"
              checked={terms}
              onChange={(checked) => setValue("terms", checked, { shouldValidate: true })}
              className="self-stretch"
            />
            {errors.terms && (
              <em role="alert" className="text-3xs font-medium text-destructive not-italic">
                {errors.terms.message}
              </em>
            )}
          </div>
          {errors.root && (
            <p role="alert" className="rounded-sm bg-destructive-soft p-2.5 text-2xs text-destructive">
              {errors.root.message}
            </p>
          )}
          <Button type="submit" disabled={signup.isPending} className="w-full">
            {signup.isPending ? "Creating account..." : "Create account"}
          </Button>
        </FormGrid>
      </form>
      <p className="mt-4 text-center text-xs text-muted-foreground">
        Prefer your phone?{" "}
        <Link href="/login" className="font-semibold">
          Sign in with a mobile OTP
        </Link>{" "}
        (new numbers get an account automatically).
      </p>
      <SampleModeNotice>
        Sample mode: your account exists only in this browser and the password is not saved.
      </SampleModeNotice>
    </AuthCard>
  );
}
