import { daysBetween } from "@/shared/lib/format";

export type BillStatus = "Paid" | "Due soon" | "Upcoming" | "Overdue" | "Scheduled";

export interface Bill {
  id: number;
  name: string;
  payee: string;
  category: string;
  amount: number;
  /** Due date, "YYYY-MM-DD". */
  dueISO: string;
  frequency: string;
  payment: string;
  account: string;
  status: BillStatus;
  reminder: boolean;
  /** Last payment date, "YYYY-MM-DD", or null when never paid. */
  lastPaidISO: string | null;
  notes: string;
}

/** The "current date" the fixtures were written against. A real backend replaces this. */
export const BILLS_TODAY = "2026-10-10";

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
export const paymentMethods = ["UPI", "Credit Card", "Debit Card", "Bank Transfer", "Cash", "Other"];
export const paymentAccounts = [
  "HDFC Savings • 7742",
  "HDFC Regalia • 4821",
  "ICICI Debit • 1074",
  "Google Pay • sourav@okhdfcbank",
];
export const billStatuses: BillStatus[] = ["Paid", "Due soon", "Upcoming", "Overdue", "Scheduled"];

/** Days until the bill is due (negative when overdue). */
export const billDays = (bill: Pick<Bill, "dueISO">) => daysBetween(BILLS_TODAY, bill.dueISO);

/** Status a newly added bill starts with, based on how close its due date is. */
export function initialStatus(dueISO: string): BillStatus {
  const days = daysBetween(BILLS_TODAY, dueISO);
  if (days < 0) return "Overdue";
  if (days <= 3) return "Due soon";
  return "Upcoming";
}

export const billFixtures: Bill[] = [
  { id: 1, name: "Electricity Bill", payee: "Tata Power", category: "Utilities", amount: 1499, dueISO: "2026-10-12", frequency: "Monthly", payment: "UPI", account: "Google Pay • sourav@okhdfcbank", status: "Due soon", reminder: true, lastPaidISO: "2026-09-12", notes: "Monthly electricity bill for the primary residence." },
  { id: 2, name: "Internet Bill", payee: "Airtel Fiber", category: "Internet", amount: 999, dueISO: "2026-10-15", frequency: "Monthly", payment: "Credit Card", account: "HDFC Regalia • 4821", status: "Scheduled", reminder: true, lastPaidISO: "2026-09-15", notes: "Auto-pay is scheduled on the due date." },
  { id: 3, name: "Water Bill", payee: "Water Supply", category: "Utilities", amount: 650, dueISO: "2026-10-08", frequency: "Monthly", payment: "UPI", account: "Google Pay • sourav@okhdfcbank", status: "Overdue", reminder: true, lastPaidISO: "2026-09-08", notes: "Municipal water supply bill." },
  { id: 4, name: "Mobile Recharge", payee: "Airtel", category: "Mobile", amount: 799, dueISO: "2026-10-19", frequency: "Monthly", payment: "Debit Card", account: "ICICI Debit • 1074", status: "Upcoming", reminder: true, lastPaidISO: "2026-09-19", notes: "Postpaid family mobile plan." },
  { id: 5, name: "House Rent", payee: "Landlord", category: "Housing", amount: 18000, dueISO: "2026-10-05", frequency: "Monthly", payment: "Bank Transfer", account: "HDFC Savings • 7742", status: "Paid", reminder: true, lastPaidISO: "2026-10-05", notes: "Monthly rent transferred to the landlord." },
  { id: 6, name: "Gas Bill", payee: "Indane Gas", category: "Utilities", amount: 950, dueISO: "2026-10-24", frequency: "Monthly", payment: "UPI", account: "Google Pay • sourav@okhdfcbank", status: "Upcoming", reminder: false, lastPaidISO: "2026-08-22", notes: "Domestic LPG cylinder payment." },
  { id: 7, name: "Credit Card Bill", payee: "HDFC Bank", category: "Credit Card", amount: 8500, dueISO: "2026-10-09", frequency: "Monthly", payment: "Bank Transfer", account: "HDFC Savings • 7742", status: "Overdue", reminder: true, lastPaidISO: "2026-09-10", notes: "Statement balance for HDFC Regalia card." },
];
