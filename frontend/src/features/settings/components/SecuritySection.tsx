"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Laptop, Smartphone, Trash2 } from "lucide-react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Badge, Button, IconTile } from "@/shared/ui/primitives";
import { ConfirmDialog } from "@/shared/ui/ConfirmDialog";
import { Field, FormGrid, PasswordInput } from "@/shared/ui/form";
import { toast } from "@/shared/ui/toast";
import { clearSession } from "@/shared/auth/session";
import { passwordSchema } from "@/shared/lib/validation";
import { isBackendConfigured } from "@/shared/lib/api/client";
import { useChangePassword, useDeleteAccount, useRevokeOtherSessions, useSessions } from "../hooks";
import { SettingRow, SettingsSection } from "./SettingsSection";

const passwordFormSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password."),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, "Confirm your new password."),
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords don't match.",
  })
  .refine((values) => values.newPassword !== values.currentPassword, {
    path: ["newPassword"],
    message: "Choose a password you haven't used here.",
  });
type PasswordValues = z.infer<typeof passwordFormSchema>;

function ChangePassword() {
  const change = useChangePassword();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    control,
    formState: { errors },
  } = useForm<PasswordValues>({
    resolver: zodResolver(passwordFormSchema),
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
  });
  const filled = useWatch({ control, name: ["currentPassword", "newPassword"] }).every(Boolean);

  const onSubmit = ({ currentPassword, newPassword }: PasswordValues) =>
    change.mutate(
      { currentPassword, newPassword },
      {
        onSuccess: () => {
          reset();
          toast.success("Password changed");
        },
        onError: (error) => setError("root", { message: error.message || "Couldn't change your password." }),
      },
    );

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <SettingsSection
        title="Password"
        subtitle="Use a strong password you don't use anywhere else."
        footer={
          <Button type="submit" disabled={!filled || change.isPending}>
            {change.isPending ? "Updating..." : "Update password"}
          </Button>
        }
      >
        <FormGrid className="max-w-md">
          <Field label="Current password" required error={errors.currentPassword?.message}>
            <PasswordInput autoComplete="current-password" invalid={!!errors.currentPassword} {...register("currentPassword")} />
          </Field>
          <Field
            label="New password"
            required
            error={errors.newPassword?.message}
            hint="At least 8 characters, with a letter and a number."
          >
            <PasswordInput autoComplete="new-password" invalid={!!errors.newPassword} {...register("newPassword")} />
          </Field>
          <Field label="Confirm new password" required error={errors.confirmPassword?.message}>
            <PasswordInput autoComplete="new-password" invalid={!!errors.confirmPassword} {...register("confirmPassword")} />
          </Field>
          {errors.root && (
            <p role="alert" className="rounded-sm bg-destructive-soft p-2.5 text-2xs text-destructive">
              {errors.root.message}
            </p>
          )}
        </FormGrid>
      </SettingsSection>
    </form>
  );
}

function Sessions() {
  const { data: sessions = [] } = useSessions();
  const revoke = useRevokeOtherSessions();
  const others = sessions.filter((item) => !item.current).length;

  return (
    <SettingsSection
      title="Active sessions"
      subtitle={isBackendConfigured ? "Devices signed in to your account." : "Sample data: real sessions appear once the backend is connected."}
      footer={
        <Button
          variant="secondary"
          disabled={others === 0 || revoke.isPending}
          onClick={() => revoke.mutate(undefined, { onSuccess: () => toast.success("Signed out of other devices") })}
        >
          Sign out other devices
        </Button>
      }
    >
      <ul>
        {sessions.map((item) => {
          const Icon = /iPhone|Android/.test(item.device) ? Smartphone : Laptop;
          return (
            <li key={item.id} className="flex items-center gap-3 border-b border-border py-2.5 first:pt-0 last:border-b-0 last:pb-0">
              <IconTile tone="slate">
                <Icon size="1.0625rem" />
              </IconTile>
              <span className="flex min-w-0 flex-1 flex-col gap-0.75">
                <strong className="truncate text-xs">{item.device}</strong>
                <small className="text-2xs text-subtle-foreground">
                  {item.location} · {item.lastActive}
                </small>
              </span>
              {item.current && <Badge tone="emerald">This device</Badge>}
            </li>
          );
        })}
      </ul>
    </SettingsSection>
  );
}

function DeleteAccount() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const remove = useDeleteAccount();
  const [confirming, setConfirming] = useState(false);

  const confirm = () =>
    remove.mutate(undefined, {
      onSuccess: () => {
        clearSession(true);
        queryClient.clear();
        router.replace("/signup");
      },
      onSettled: () => setConfirming(false),
    });

  return (
    <>
      <SettingsSection
        tone="danger"
        title="Delete account"
        subtitle="Permanently remove your account and all of its data."
      >
        <SettingRow title="Delete this account" description="This can't be undone. Export anything you need first.">
          <Button variant="danger" onClick={() => setConfirming(true)}>
            <Trash2 size="0.9375rem" />
            Delete account
          </Button>
        </SettingRow>
      </SettingsSection>
      {confirming && (
        <ConfirmDialog
          title="Delete your account?"
          description="Your profile, settings and tracked data will be permanently removed. This action cannot be undone."
          confirmLabel="Delete account"
          onCancel={() => setConfirming(false)}
          onConfirm={confirm}
        />
      )}
    </>
  );
}

export function SecuritySection() {
  return (
    <div className="grid gap-(--page-gap) *:min-w-0">
      <ChangePassword />
      <Sessions />
      <DeleteAccount />
    </div>
  );
}
