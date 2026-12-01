/** Always derived by the server from the due date and payments; never stored or set by the client. */
export type BillStatus = "Paid" | "Due soon" | "Upcoming" | "Overdue";

export interface Bill {
  id: string;
  name: string;
  payee: string;
  category: string;
  amount: number;
  /** "YYYY-MM-DD". For a repeating bill this moves to the next cycle each time it is paid. */
  dueDate: string;
  /** Days until the due date; negative when overdue. */
  daysUntilDue: number;
  frequency: string;
  status: BillStatus;
  paymentMethod: string;
  paymentAccount: string;
  reminderEnabled: boolean;
  /** Date of the most recent payment, or null when never paid. */
  lastPaidOn: string | null;
  notes: string;
  createdAt: string;
}

export interface BillInput {
  name: string;
  payee: string;
  category: string;
  amount: number;
  dueDate: string;
  frequency: string;
  paymentMethod?: string;
  paymentAccount?: string;
  reminderEnabled: boolean;
  notes?: string;
}

export type SummaryPeriod = "this_month" | "next_month";

export interface BillSummary {
  period: SummaryPeriod;
  totalDue: number;
  dueInPeriod: number;
  overdueCount: number;
  paidInPeriod: number;
}
