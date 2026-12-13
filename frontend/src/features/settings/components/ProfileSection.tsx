"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ApiError } from "@/shared/lib/api/types";
import { Button } from "@/shared/ui/primitives";
import { Field, FormGrid, FormRow, Input } from "@/shared/ui/form";
import { toast } from "@/shared/ui/toast";
import { initialsOf, useCurrentUser } from "@/shared/auth/session";
import { emailSchema, nameSchema, phoneSchema } from "@/shared/lib/validation";
import { useUpdateProfile } from "../hooks";
import { SettingsSection } from "./SettingsSection";

const schema = z.object({ name: nameSchema, email: emailSchema, phone: phoneSchema });
type Values = z.infer<typeof schema>;

export function ProfileSection() {
  const user = useCurrentUser();
  const update = useUpdateProfile();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isDirty },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: user.name, email: user.email, phone: user.phone },
  });

  const onSubmit = (values: Values) =>
    update.mutate(values, {
      onSuccess: (saved) => {
        reset({ name: saved.name, email: saved.email, phone: saved.phone });
        toast.success("Profile updated");
      },
      onError: (error) => {
        const details = error instanceof ApiError ? error.details : undefined;
        const fields = (["name", "email", "phone"] as const).filter((key) => details?.[key]?.[0]);
        for (const key of fields) setError(key, { message: details?.[key]?.[0] });
        if (fields.length === 0)
          setError("root", { message: error.message || "Couldn't save your profile." });
      },
    });

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <SettingsSection
        title="Profile"
        subtitle="Your name and contact details."
        footer={
          <>
            <Button variant="secondary" disabled={!isDirty} onClick={() => reset()}>
              Reset
            </Button>
            <Button type="submit" disabled={!isDirty || update.isPending}>
              {update.isPending ? "Saving..." : "Save changes"}
            </Button>
          </>
        }
      >
        <div className="mb-4 flex items-center gap-3">
          <span
            aria-hidden
            className="grid size-14 place-items-center rounded-full bg-primary-muted text-2xl font-bold text-primary-strong"
          >
            {initialsOf(user.name)}
          </span>
          <span className="flex flex-col gap-0.75">
            <strong className="text-sm">{user.name}</strong>
            <small className="text-2xs text-subtle-foreground">
              Your avatar shows your initials.
            </small>
          </span>
        </div>
        <FormGrid>
          <FormRow>
            <Field label="Full name" required error={errors.name?.message}>
              <Input autoComplete="name" invalid={!!errors.name} {...register("name")} />
            </Field>
            <Field label="Email" required error={errors.email?.message}>
              <Input
                type="email"
                autoComplete="email"
                invalid={!!errors.email}
                {...register("email")}
              />
            </Field>
          </FormRow>
          <Field label="Phone" optional error={errors.phone?.message}>
            <Input
              type="tel"
              autoComplete="tel"
              placeholder="+91 98765 43210"
              invalid={!!errors.phone}
              {...register("phone")}
            />
          </Field>
          {errors.root && (
            <p
              role="alert"
              className="rounded-sm bg-destructive-soft p-2.5 text-2xs text-destructive"
            >
              {errors.root.message}
            </p>
          )}
        </FormGrid>
      </SettingsSection>
    </form>
  );
}
