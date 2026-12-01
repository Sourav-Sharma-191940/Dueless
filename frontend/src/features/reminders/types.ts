export type ReminderStatus = "Pending" | "Due today" | "Upcoming" | "Overdue" | "Completed" | "Snoozed";
export type Priority = "High" | "Medium" | "Low";

export interface Reminder {
  id: string;
  title: string;
  description: string;
  /** What it is about, as free text ("Tata Power"). */
  related: string;
  category: string;
  /** "YYYY-MM-DD" */
  dueDate: string;
  /** "HH:mm", or null for an all-day reminder. */
  dueTime: string | null;
  priority: Priority;
  /** Derived by the server from the dates and whether it was completed or snoozed. */
  status: ReminderStatus;
  repeat: string;
  notification: string;
  enabled: boolean;
  notes: string;
  completedOn: string | null;
  snoozedUntil: string | null;
  createdAt: string;
}

export interface ReminderInput {
  title: string;
  description?: string;
  related?: string;
  category: string;
  dueDate: string;
  dueTime?: string | null;
  priority: Priority;
  repeat: string;
  notification: string;
  enabled: boolean;
  notes?: string;
}

export interface ReminderSummary {
  completed: number;
  snoozed: number;
  overdue: number;
  dueToday: number;
  upcoming: number;
  pending: number;
  /** Everything not completed. */
  active: number;
}

/** What completing returns: the completed reminder, and the next one if it repeats. */
export type CompleteResult = Reminder & { next: Reminder | null };
