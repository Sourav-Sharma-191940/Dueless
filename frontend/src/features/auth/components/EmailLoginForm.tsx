"use client";

import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/shared/ui/primitives";
import { Field, FormGrid, Input, PasswordInput } from "@/shared/ui/form";
import { useLogin } from "../hooks";
import { loginSchema, type LoginValues } from "../schemas";

export function EmailLoginForm() {
  const login = useLogin();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<LoginValues>({ resolver: zodResolver(loginSchema), defaultValues: { email: "", password: "" } });

  const onSubmit = (values: LoginValues) =>
    login.mutate(values, {
      onError: (error) => setError("root", { message: error.message || "Couldn't sign you in. Try again." }),
    });

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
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
        <Field label="Password" required error={errors.password?.message}>
          <PasswordInput
            autoComplete="current-password"
            placeholder="Your password"
            invalid={!!errors.password}
            {...register("password")}
          />
        </Field>
        <Link href="/forgot-password" className="justify-self-end text-xs font-semibold">
          Forgot password?
        </Link>
        {errors.root && (
          <p role="alert" className="rounded-sm bg-destructive-soft p-2.5 text-xs text-destructive">
            {errors.root.message}
          </p>
        )}
        <Button type="submit" disabled={login.isPending} className="h-10 w-full">
          {login.isPending ? "Signing in..." : "Sign in"}
        </Button>
      </FormGrid>
    </form>
  );
}
