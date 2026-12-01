import type { AnalyticsRange } from "./constants";

export interface MonthlyFlow {
  month: string;
  income: number;
  expenses: number;
}

export interface CategoryAmount {
  name: string;
  amount: number;
  /** Chart colour name, see shared/lib/chart. Assigned here, not by the server. */
  color: string;
  /**
   * % change versus the previous period (negative = lower). Only spending has it, and it is null
   * for a category that had nothing in the previous period.
   */
  change?: number | null;
}

export interface Activity {
  id: string;
  description: string;
  source: string;
  category: string;
  /** "YYYY-MM-DD" */
  date: string;
  type: "Income" | "Expense";
  amount: number;
}

export interface AnalyticsReport {
  /** Label for the previous period used in comparisons, e.g. "Dec 2025–May 2026". */
  comparedWith: string;
  /** Savings goal as a percentage of income. Null until Settings lets the user set one. */
  savingsTarget: number | null;
  /** % change versus the previous period; null when there was nothing to compare with. */
  changes: {
    income: number | null;
    expenses: number | null;
    savings: number | null;
    /** In percentage points. */
    savingsRate: number | null;
  };
  monthly: MonthlyFlow[];
  spending: CategoryAmount[];
  incomeSources: CategoryAmount[];
  /** Twelve months of spending, oldest first. */
  trend: { month: string; amount: number }[];
  commitments: {
    loans: { count: number; outstanding: number; monthlyEmi: number };
    subscriptions: { count: number; monthly: number };
    bills: { overdue: number; upcoming: number; paidThisMonth: number };
  };
  activity: Activity[];
}

export interface AnalyticsQuery {
  range: AnalyticsRange;
  /** Only for the custom range, "YYYY-MM-DD". */
  dateFrom?: string;
  dateTo?: string;
}
