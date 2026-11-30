"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/shared/ui/primitives";
import { FormModal } from "@/shared/ui/FormModal";
import { DialogFooter } from "@/shared/ui/dialog";
import { CheckTile, Field, FormGrid, FormRow, FormSelect, Input, Textarea } from "@/shared/ui/form";
import type { NewReminder } from "../api";
import {
  notificationOptions,
  priorities,
  reminderCategories,
  repeatOptions,
  type Priority,
  type Reminder,
} from "../data";

const required = ["title", "category", "dueISO"] as const;

/** Add / edit form. Pass `reminder` to edit; omit it to add. */
export function ReminderForm({
  reminder,
  defaultDate,
  onClose,
  onSave,
}: {
  reminder?: Reminder;
  /** Pre-filled due date for new reminders (e.g. the day selected in the calendar). */
  defaultDate?: string;
  onClose: () => void;
  onSave: (input: NewReminder) => void;
}) {
  const [submitted, setSubmitted] = useState(false);
  const [values, setValues] = useState({
    title: reminder?.title ?? "",
    description: reminder?.description ?? "",
    category: reminder?.category ?? "",
    related: reminder?.related ?? "",
    dueISO: reminder?.dueISO ?? defaultDate ?? "",
    time: reminder?.time ?? "",
    priority: (reminder?.priority ?? "Medium") as Priority,
    repeat: reminder?.repeat ?? "Does not repeat",
    notification: reminder?.notification ?? "1 day before",
    enabled: reminder?.enabled ?? true,
    notes: reminder?.notes ?? "",
  });
  const set = <K extends keyof typeof values>(key: K, value: (typeof values)[K]) =>
    setValues((current) => ({ ...current, [key]: value }));
  const invalid = (key: (typeof required)[number]) => submitted && !values[key];
  const incomplete = submitted && required.some((key) => !values[key]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (required.some((key) => !values[key])) return;
    onSave({
      title: values.title.trim(),
      description: values.description.trim() || "No description added.",
      related: values.related.trim() || "No related item",
      category: values.category,
      dueISO: values.dueISO,
      time: values.time,
      priority: values.priority,
      repeat: values.repeat,
      notification: values.notification,
      enabled: values.enabled,
      notes: values.notes.trim() || "No notes added.",
    });
  };

  return (
    <FormModal
      title={reminder ? "Edit reminder" : "Add reminder"}
      subtitle={
        reminder
          ? "Update the reminder details and notification."
          : "Create a reminder for an important date or task."
      }
      onSubmit={submit}
      onClose={onClose}
    >
      <FormGrid>
        <Field label="Reminder title" required error={invalid("title") && "Enter a reminder title."}>
          <Input
            invalid={invalid("title")}
            value={values.title}
            onChange={(event) => set("title", event.target.value)}
            placeholder="e.g. Pay electricity bill"
          />
        </Field>
        <Field label="Description" optional>
          <Textarea
            rows={2}
            value={values.description}
            onChange={(event) => set("description", event.target.value)}
            placeholder="What do you need to remember?"
          />
        </Field>
        <FormRow>
          <Field label="Category" required error={invalid("category") && "Select a category."}>
            <FormSelect
              invalid={invalid("category")}
              value={values.category}
              onChange={(event) => set("category", event.target.value)}
            >
              <option value="">Select category</option>
              {reminderCategories.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </FormSelect>
          </Field>
          <Field label="Related item" optional>
            <Input
              value={values.related}
              onChange={(event) => set("related", event.target.value)}
              placeholder="e.g. Tata Power"
            />
          </Field>
        </FormRow>
        <FormRow>
          <Field label="Due date" required error={invalid("dueISO") && "Pick a due date."}>
            <Input
              type="date"
              invalid={invalid("dueISO")}
              value={values.dueISO}
              onChange={(event) => set("dueISO", event.target.value)}
            />
          </Field>
          <Field label="Due time" optional>
            <Input type="time" value={values.time} onChange={(event) => set("time", event.target.value)} />
          </Field>
        </FormRow>
        <FormRow>
          <Field label="Priority">
            <FormSelect
              value={values.priority}
              onChange={(event) => set("priority", event.target.value as Priority)}
            >
              {priorities.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </FormSelect>
          </Field>
          <Field label="Repeat">
            <FormSelect value={values.repeat} onChange={(event) => set("repeat", event.target.value)}>
              {repeatOptions.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </FormSelect>
          </Field>
        </FormRow>
        <FormRow>
          <Field label="Notification preference">
            <FormSelect
              value={values.notification}
              onChange={(event) => set("notification", event.target.value)}
            >
              {notificationOptions.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </FormSelect>
          </Field>
          <CheckTile
            title="Enable reminder"
            description="Show this reminder in upcoming alerts."
            checked={values.enabled}
            onChange={(checked) => set("enabled", checked)}
          />
        </FormRow>
        <Field label="Notes" optional error={incomplete && "Complete all required fields before saving."}>
          <Textarea
            value={values.notes}
            onChange={(event) => set("notes", event.target.value)}
            placeholder="Add any helpful context..."
          />
        </Field>
      </FormGrid>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit">{reminder ? "Save changes" : "Save reminder"}</Button>
      </DialogFooter>
    </FormModal>
  );
}
