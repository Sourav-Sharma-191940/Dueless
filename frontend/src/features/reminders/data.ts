import { daysBetween } from "@/shared/lib/format";

export type ReminderStatus = "Pending" | "Due today" | "Upcoming" | "Overdue" | "Completed" | "Snoozed";
export type Priority = "High" | "Medium" | "Low";

export interface Reminder {
  id: number;
  title: string;
  description: string;
  related: string;
  category: string;
  /** Due date, "YYYY-MM-DD". */
  dueISO: string;
  /** Due time, "HH:mm" (24-hour), or "" for an all-day reminder. */
  time: string;
  priority: Priority;
  status: ReminderStatus;
  repeat: string;
  notification: string;
  enabled: boolean;
  notes: string;
}

/** The "current date" the fixtures were written against. A real backend replaces this. */
export const REMINDERS_TODAY = "2026-11-05";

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

export const reminderDays = (reminder: Pick<Reminder, "dueISO">) =>
  daysBetween(REMINDERS_TODAY, reminder.dueISO);

/** Status a newly added reminder starts with, based on its due date. */
export function initialReminderStatus(dueISO: string): ReminderStatus {
  const days = daysBetween(REMINDERS_TODAY, dueISO);
  if (days < 0) return "Overdue";
  if (days === 0) return "Due today";
  return days <= 7 ? "Upcoming" : "Pending";
}

/** "18:00" → "6:00 PM"; empty → "All day". */
export function formatTime(time: string): string {
  if (!time) return "All day";
  const [hours, minutes] = time.split(":").map(Number);
  const suffix = hours >= 12 ? "PM" : "AM";
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

export const reminderFixtures: Reminder[] = [
  { id: 1, title: "Pay Electricity Bill", description: "Pay the monthly electricity bill before the end of the day.", related: "Tata Power", category: "Bills & Payments", dueISO: "2026-11-05", time: "18:00", priority: "High", status: "Due today", repeat: "Monthly", notification: "30 minutes before", enabled: true, notes: "Verify the meter reading before paying." },
  { id: 2, title: "Home Loan EMI", description: "Ensure sufficient balance for the scheduled home loan debit.", related: "HDFC Bank", category: "Loans & EMIs", dueISO: "2026-11-08", time: "09:00", priority: "High", status: "Upcoming", repeat: "Monthly", notification: "1 day before", enabled: true, notes: "EMI is auto-debited from HDFC Savings." },
  { id: 3, title: "Renew Netflix Subscription", description: "Review the current plan before the next renewal.", related: "Netflix", category: "Subscriptions", dueISO: "2026-11-12", time: "10:00", priority: "Medium", status: "Pending", repeat: "Monthly", notification: "3 days before", enabled: true, notes: "Check whether the Premium plan is still needed." },
  { id: 4, title: "Renew Car Insurance", description: "Renew the comprehensive motor insurance policy.", related: "Insurance", category: "Documents", dueISO: "2026-11-15", time: "11:30", priority: "High", status: "Pending", repeat: "Yearly", notification: "7 days before", enabled: true, notes: "Compare the renewal quote with two other providers." },
  { id: 5, title: "Pay Internet Bill", description: "Clear the outstanding broadband invoice.", related: "Airtel Fiber", category: "Bills & Payments", dueISO: "2026-11-03", time: "20:00", priority: "High", status: "Overdue", repeat: "Monthly", notification: "1 day before", enabled: true, notes: "Service may be interrupted if payment is delayed." },
  { id: 6, title: "Review Credit Card Statement", description: "Review recent charges and identify any discrepancies.", related: "HDFC Bank", category: "Personal", dueISO: "2026-11-10", time: "19:00", priority: "Medium", status: "Pending", repeat: "Monthly", notification: "1 day before", enabled: true, notes: "Check travel and dining transactions in particular." },
  { id: 7, title: "Update Passport Documents", description: "Gather the documents needed for passport renewal.", related: "Passport", category: "Documents", dueISO: "2026-11-20", time: "16:00", priority: "Low", status: "Pending", repeat: "Does not repeat", notification: "3 days before", enabled: true, notes: "Prepare address proof and recent photographs." },
  { id: 8, title: "Upload Rent Receipt", description: "Save the latest rent receipt in Documents.", related: "House Rent", category: "Documents", dueISO: "2026-11-02", time: "17:30", priority: "Low", status: "Completed", repeat: "Monthly", notification: "At due time", enabled: false, notes: "Completed and filed under Housing." },
];
