import type { Subscription } from "./types";

export const subscriptionCategories = [
  "Entertainment",
  "Music",
  "Productivity",
  "Cloud Storage",
  "Utilities",
  "Health & Fitness",
  "Education",
  "Other",
];

export const billingFrequencies = ["Weekly", "Monthly", "Quarterly", "Yearly"] as const;
export const subscriptionStatuses = ["Active", "Trial", "Paused", "Cancelled"] as const;
export const subscriptionPaymentMethods = ["UPI", "Credit Card", "Debit Card", "Bank Transfer", "Other"];
export const reminderTimings = ["1 day before", "3 days before", "7 days before", "30 days before"];

/** The label shown on a badge: a running subscription about to renew reads "Expiring soon". */
export const displayStatus = (item: Pick<Subscription, "status" | "expiringSoon">) =>
  item.expiringSoon ? "Expiring soon" : item.status;

/** Status choices in the list filter. */
export const statusFilters = ["Active", "Trial", "Paused", "Cancelled", "Expiring soon"] as const;

/** Whether the subscription is still running (and so has a payment to track). */
export const isRunning = (item: Pick<Subscription, "status">) =>
  item.status === "Active" || item.status === "Trial";
