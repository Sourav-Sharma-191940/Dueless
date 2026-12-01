import type { Priority, ReminderStatus } from "./types";

export const reminderCategories = [
  "Bills & Payments",
  "Loans & EMIs",
  "Subscriptions",
  "Documents",
  "Personal",
  "Other",
];

export const priorities: Priority[] = ["High", "Medium", "Low"];

export const reminderStatuses: ReminderStatus[] = [
  "Pending",
  "Due today",
  "Upcoming",
  "Overdue",
  "Completed",
  "Snoozed",
];

export const repeatOptions = ["Does not repeat", "Daily", "Weekly", "Monthly", "Yearly"];

export const notificationOptions = [
  "At due time",
  "30 minutes before",
  "1 day before",
  "3 days before",
  "7 days before",
];

/** "18:00" → "6:00 PM"; no time → "All day". */
export function formatTime(time: string | null): string {
  if (!time) return "All day";
  const [hours, minutes] = time.split(":").map(Number);
  const suffix = hours >= 12 ? "PM" : "AM";
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${suffix}`;
}
