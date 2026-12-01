import type { BillStatus } from "./types";

export const billCategories = [
  "Utilities",
  "Housing",
  "Internet",
  "Mobile",
  "Insurance",
  "Credit Card",
  "Education",
  "Healthcare",
  "Other",
];

export const billFrequencies = ["One-time", "Weekly", "Monthly", "Quarterly", "Half-yearly", "Yearly"];
export const billPaymentMethods = ["UPI", "Credit Card", "Debit Card", "Bank Transfer", "Cash", "Other"];
export const billStatuses: BillStatus[] = ["Paid", "Due soon", "Upcoming", "Overdue"];
