export type TransactionType = "Expense" | "Income";

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;
  description: string;
  merchant: string;
  category: string;
  paymentMethod: string;
  /** "YYYY-MM-DD" */
  date: string;
  notes: string;
  createdAt: string;
}

/** What the add/edit form sends. */
export interface TransactionInput {
  type: TransactionType;
  amount: number;
  description: string;
  merchant?: string;
  category: string;
  paymentMethod: string;
  date: string;
  notes?: string;
}

export interface TransactionFilters {
  search?: string;
  type?: TransactionType;
  category?: string;
  paymentMethod?: string;
  dateFrom?: string;
  dateTo?: string;
  /** e.g. "-date", "amount" */
  ordering?: string;
  page?: number;
  pageSize?: number;
}

export interface SummaryPoint {
  /** First day of the bucket, "YYYY-MM-DD". */
  date: string;
  current: number;
  previous: number;
}

export interface TransactionSummary {
  dateFrom: string;
  dateTo: string;
  granularity: "day" | "month";
  totalExpenses: number;
  totalIncome: number;
  netSavings: number;
  transactionCount: number;
  previous: { totalExpenses: number; totalIncome: number };
  byCategory: { category: string; amount: number }[];
  trend: SummaryPoint[];
}
