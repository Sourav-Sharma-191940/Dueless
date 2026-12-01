import { request, requestAll } from "@/shared/lib/api/client";
import type { CompleteResult, Reminder, ReminderInput, ReminderSummary } from "./types";

/** Reminders data access: the single seam between the UI and the `/reminders` endpoints. */

/** A workspace has tens of reminders, so the page loads all of them and filters locally. */
export const fetchReminders = () => requestAll<Reminder>("/reminders");

export const fetchReminderSummary = () => request<ReminderSummary>("/reminders/summary");

export const createReminder = (input: ReminderInput) =>
  request<Reminder>("/reminders", { method: "POST", body: input });

export const updateReminder = (id: string, input: Partial<ReminderInput>) =>
  request<Reminder>(`/reminders/${id}`, { method: "PATCH", body: input });

export const deleteReminder = (id: string) => request<null>(`/reminders/${id}`, { method: "DELETE" });

/** `dueDate` is the occurrence being completed, so a repeated request cannot complete the next one. */
export const completeReminder = (id: string, dueDate: string) =>
  request<CompleteResult>(`/reminders/${id}/complete`, { method: "POST", body: { dueDate } });

export const snoozeReminder = (id: string, days: number) =>
  request<Reminder>(`/reminders/${id}/snooze`, { method: "POST", body: { days } });
