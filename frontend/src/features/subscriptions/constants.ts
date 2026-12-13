import { describeDays, formatDate } from "@/shared/lib/format";
import type { BillingFrequency, IntervalUnit, Subscription } from "./types";

export const subscriptionCategories = [
  "Entertainment",
  "Music",
  "Productivity",
  "Cloud Storage",
  "Utilities",
  "Mobile & Internet",
  "Health & Fitness",
  "Education",
  "Other",
];

export const billingFrequencies = ["Weekly", "Monthly", "Quarterly", "Yearly", "Custom"] as const;
export const intervalUnits = ["Days", "Weeks", "Months"] as const;

/** Validity periods of Indian prepaid recharges. */
export const rechargeDays = [28, 56, 84, 365];

/** Cycle choices in the form: the common ones first, then "every N days, weeks or months". */
export const cycleChoices: { value: BillingFrequency; label: string }[] = [
  { value: "Monthly", label: "Monthly (same date every month)" },
  { value: "Quarterly", label: "Every 3 months" },
  { value: "Yearly", label: "Yearly" },
  { value: "Weekly", label: "Weekly" },
  { value: "Custom", label: "Every N days, weeks or months" },
];

/** Typical free-trial lengths. */
export const trialLengths: { label: string; days?: number; months?: number }[] = [
  { label: "7 days", days: 7 },
  { label: "14 days", days: 14 },
  { label: "30 days", days: 30 },
  { label: "3 months", months: 3 },
  { label: "6 months", months: 6 },
  { label: "1 year", months: 12 },
];

export const forWhomSuggestions = ["Self", "Spouse", "Son", "Daughter", "Mum", "Dad", "Friend"];

/** One-tap starting points in the Add form. Everything they fill in stays editable. */
export const presets: {
  label: string;
  category: string;
  frequency: BillingFrequency;
  intervalCount?: number;
  intervalUnit?: IntervalUnit;
  namePlaceholder: string;
  numberLabel: string;
}[] = [
  {
    label: "Recharge",
    category: "Mobile & Internet",
    frequency: "Custom",
    intervalCount: 28,
    intervalUnit: "Days",
    namePlaceholder: "e.g. Jio prepaid",
    numberLabel: "Mobile number",
  },
  {
    label: "WiFi",
    category: "Mobile & Internet",
    frequency: "Monthly",
    namePlaceholder: "e.g. Airtel broadband",
    numberLabel: "Account number",
  },
  {
    label: "DTH",
    category: "Entertainment",
    frequency: "Monthly",
    namePlaceholder: "e.g. Tata Play",
    numberLabel: "Subscriber ID",
  },
  {
    label: "OTT",
    category: "Entertainment",
    frequency: "Monthly",
    namePlaceholder: "e.g. Netflix",
    numberLabel: "Account number",
  },
  {
    label: "Gym",
    category: "Health & Fitness",
    frequency: "Monthly",
    namePlaceholder: "e.g. Cult Fit",
    numberLabel: "Membership number",
  },
];
export const subscriptionStatuses = ["Active", "Trial", "Paused", "Cancelled"] as const;
export const subscriptionPaymentMethods = ["UPI", "Credit Card", "Debit Card", "Bank Transfer", "Other"];
export const reminderTimings = ["1 day before", "3 days before", "7 days before", "30 days before"];

/** The label shown on a badge: past its end date, or about to renew, otherwise what the user set. */
export const displayStatus = (item: Pick<Subscription, "status" | "expiringSoon" | "ended">) =>
  item.ended ? "Ended" : item.expiringSoon ? "Expiring soon" : item.status;

/** Status choices in the list filter. */
export const statusFilters = ["Active", "Trial", "Paused", "Cancelled", "Expiring soon", "Ended"] as const;

/** The line under a date: how far off the next payment is, or why there is none. */
export const renewalNote = (item: Subscription) => {
  if (item.paymentDue) return describeDays(item.renewalInDays);
  if (item.endDate && (item.status === "Active" || item.status === "Trial")) {
    return `${item.ended ? "Ended" : "Ends"} ${formatDate(item.endDate)}`;
  }
  return "Not renewing";
};
