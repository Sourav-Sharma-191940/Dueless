"use client";

import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/shared/ui/primitives";
import { FormModal } from "@/shared/ui/FormModal";
import { DialogFooter } from "@/shared/ui/dialog";
import { CheckTile, Field, FormGrid, FormRow, FormSelect, Input, Textarea } from "@/shared/ui/form";
import { applyApiError } from "@/shared/lib/api/form-errors";
import { notificationOptions, priorities, reminderCategories, repeatOptions } from "../constants";
import { useCreateReminder, useUpdateReminder } from "../hooks";
import type { Reminder } from "../types";

const schema = z.object({
  title: z.string().trim().min(1, "Enter a reminder title.").max(200, "Keep it under 200 characters."),
  description: z.string().max(2000, "Keep it under 2000 characters."),
  category: z.string().min(1, "Select a category."),
  related: z.string().trim().max(120, "Keep it under 120 characters."),
  dueDate: z.string().min(1, "Pick a due date."),
  dueTime: z.string(),
  priority: z.enum(["High", "Medium", "Low"]),
  repeat: z.string(),
  notification: z.string(),
  enabled: z.boolean(),
  notes: z.string().max(2000, "Keep it under 2000 characters."),
});
type Values = z.infer<typeof schema>;

const FIELDS = [
  "title",
  "description",
  "category",
  "related",
  "dueDate",
  "dueTime",
  "priority",
  "repeat",
  "notification",
  "notes",
] as const;

/** Add / edit form. Pass `reminder` to edit; omit it to add. */
export function ReminderForm({
  reminder,
  defaultDate,
  onClose,
  onSaved,
}: {
  reminder?: Reminder;
  /** Pre-filled due date for new reminders (e.g. the day selected in the calendar). */
  defaultDate?: string;
  onClose: () => void;
  onSaved: (saved: Reminder, created: boolean) => void;
}) {
  const create = useCreateReminder(true);
  const update = useUpdateReminder();
  const pending = create.isPending || update.isPending;
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    control,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: reminder?.title ?? "",
      description: reminder?.description ?? "",
      category: reminder?.category ?? "",
      related: reminder?.related ?? "",
      dueDate: reminder?.dueDate ?? defaultDate ?? "",
      dueTime: reminder?.dueTime ?? "",
      priority: reminder?.priority ?? "Medium",
      repeat: reminder?.repeat ?? "Does not repeat",
      notification: reminder?.notification ?? "1 day before",
      enabled: reminder?.enabled ?? true,
      notes: reminder?.notes ?? "",
    },
  });
  const enabled = useWatch({ control, name: "enabled" });

  const onSubmit = (values: Values) => {
    const input = { ...values, dueTime: values.dueTime || null };
    const callbacks = {
      onSuccess: (saved: Reminder) => onSaved(saved, !reminder),
      onError: (error: unknown) => applyApiError(error, setError, FIELDS, "Couldn't save the reminder."),
    };
    if (reminder) update.mutate({ id: reminder.id, input }, callbacks);
    else create.mutate(input, callbacks);
  };

  return (
    <FormModal
      title={reminder ? "Edit reminder" : "Add reminder"}
      subtitle={
        reminder
          ? "Update the reminder details and notification."
          : "Create a reminder for an important date or task."
      }
      onSubmit={handleSubmit(onSubmit)}
      onClose={onClose}
    >
      <FormGrid>
        <Field label="Reminder title" required error={errors.title?.message}>
          <Input invalid={!!errors.title} placeholder="e.g. Pay electricity bill" {...register("title")} />
        </Field>
        <Field label="Description" optional error={errors.description?.message}>
          <Textarea rows={2} placeholder="What do you need to remember?" {...register("description")} />
        </Field>
        <FormRow>
          <Field label="Category" required error={errors.category?.message}>
            <FormSelect invalid={!!errors.category} {...register("category")}>
              <option value="">Select category</option>
              {reminderCategories.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </FormSelect>
          </Field>
          <Field label="Related item" optional error={errors.related?.message}>
            <Input placeholder="e.g. Tata Power" {...register("related")} />
          </Field>
        </FormRow>
        <FormRow>
          <Field label="Due date" required error={errors.dueDate?.message}>
            <Input type="date" invalid={!!errors.dueDate} {...register("dueDate")} />
          </Field>
          <Field label="Due time" optional error={errors.dueTime?.message}>
            <Input type="time" {...register("dueTime")} />
          </Field>
        </FormRow>
        <FormRow>
          <Field label="Priority">
            <FormSelect {...register("priority")}>
              {priorities.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </FormSelect>
          </Field>
          <Field label="Repeat">
            <FormSelect {...register("repeat")}>
              {repeatOptions.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </FormSelect>
          </Field>
        </FormRow>
        <FormRow>
          <Field label="Notification preference">
            <FormSelect {...register("notification")}>
              {notificationOptions.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </FormSelect>
          </Field>
          <CheckTile
            title="Enable reminder"
            description="Show this reminder in upcoming alerts."
            checked={enabled}
            onChange={(checked) => setValue("enabled", checked)}
          />
        </FormRow>
        <p className="text-3xs text-subtle-foreground">
          Your notification preference is saved, but alerts are not sent yet. Reminders appear in Dueless.
        </p>
        <Field label="Notes" optional error={errors.notes?.message}>
          <Textarea placeholder="Add any helpful context..." {...register("notes")} />
        </Field>
        {errors.root && (
          <p role="alert" className="rounded-sm bg-destructive-soft p-2.5 text-xs text-destructive">
            {errors.root.message}
          </p>
        )}
      </FormGrid>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : reminder ? "Save changes" : "Save reminder"}
        </Button>
      </DialogFooter>
    </FormModal>
  );
}
