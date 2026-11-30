import { isBackendConfigured, request } from "@/shared/lib/api/client";
import { initialReminderStatus, reminderFixtures, type Reminder, type ReminderStatus } from "./data";

/**
 * Reminders data access: the single seam between the UI and the data source.
 * Fixtures today; `/reminders` endpoints once NEXT_PUBLIC_API_BASE_URL is set.
 */
export async function fetchReminders(): Promise<Reminder[]> {
  if (isBackendConfigured) return request<Reminder[]>("/reminders");
  return reminderFixtures;
}

export type NewReminder = Omit<Reminder, "id" | "status">;

export async function createReminder(input: NewReminder): Promise<Reminder> {
  if (isBackendConfigured) return request<Reminder>("/reminders", { method: "POST", body: input });
  return { ...input, id: Date.now(), status: initialReminderStatus(input.dueISO) };
}

export async function updateReminder(reminder: Reminder): Promise<Reminder> {
  if (isBackendConfigured) {
    return request<Reminder>(`/reminders/${reminder.id}`, { method: "PATCH", body: reminder });
  }
  return reminder;
}

export async function setReminderStatus(reminder: Reminder, status: ReminderStatus): Promise<Reminder> {
  if (isBackendConfigured) {
    return request<Reminder>(`/reminders/${reminder.id}`, { method: "PATCH", body: { status } });
  }
  return { ...reminder, status };
}

export async function deleteReminder(id: number): Promise<void> {
  if (isBackendConfigured) await request<null>(`/reminders/${id}`, { method: "DELETE" });
}
