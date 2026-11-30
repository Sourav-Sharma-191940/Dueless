export const analyticsRanges = [
  "This month",
  "Last month",
  "Last 3 months",
  "Last 6 months",
  "This year",
  "Custom range",
] as const;
export type AnalyticsRange = (typeof analyticsRanges)[number];

export interface MonthlyFlow {
  month: string;
  income: number;
  expenses: number;
}

export interface CategoryAmount {
  name: string;
  amount: number;
  /** Chart colour name, see shared/lib/chart. */
  color: string;
  /** % change versus the previous period (negative = lower). Only spending has it. */
  change?: number;
}

export interface Activity {
  id: number;
  description: string;
  source: string;
  category: string;
  /** "YYYY-MM-DD" */
  dateISO: string;
  type: "Income" | "Expense";
  amount: number;
}

export interface AnalyticsReport {
  /** Label for the previous period used in comparisons, e.g. "May–Oct 2026". */
  comparedWith: string;
  /** Savings goal as a percentage of income. */
  savingsTarget: number;
  /** % change versus the previous period for each headline number. */
  changes: { income: number; expenses: number; savings: number; savingsRate: number };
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

/**
 * One fixture stands in for every range except "Custom range" (no data), so the
 * loading and empty states can be exercised. A real backend returns the report
 * for the requested range.
 */
export const analyticsFixture: AnalyticsReport = {
  comparedWith: "Dec 2025–May 2026",
  savingsTarget: 40,
  changes: { income: 8.4, expenses: 4.1, savings: 12.6, savingsRate: 2.1 },
  monthly: [
    { month: "Jun", income: 112000, expenses: 62000 },
    { month: "Jul", income: 118000, expenses: 71000 },
    { month: "Aug", income: 124000, expenses: 65000 },
    { month: "Sep", income: 122000, expenses: 74120 },
    { month: "Oct", income: 136000, expenses: 70000 },
    { month: "Nov", income: 142000, expenses: 67240 },
  ],
  spending: [
    { name: "Housing", amount: 132000, color: "indigo", change: 6.8 },
    { name: "Food & Dining", amount: 75400, color: "emerald", change: -3.2 },
    { name: "Travel", amount: 58800, color: "amber", change: 12.4 },
    { name: "Utilities", amount: 41040, color: "blue", change: 4.7 },
    { name: "Shopping", amount: 37200, color: "rose", change: -8.1 },
    { name: "Healthcare", amount: 25200, color: "violet", change: 2.6 },
    { name: "Education", amount: 22800, color: "cyan", change: 1.4 },
    { name: "Other", amount: 16920, color: "slate", change: -0.9 },
  ],
  incomeSources: [
    { name: "Salary", amount: 640000, color: "indigo" },
    { name: "Freelance", amount: 64000, color: "emerald" },
    { name: "Business", amount: 28000, color: "amber" },
    { name: "Interest", amount: 12000, color: "blue" },
    { name: "Other income", amount: 10000, color: "slate" },
  ],
  trend: [
    { month: "Dec", amount: 58000 },
    { month: "Jan", amount: 54000 },
    { month: "Feb", amount: 48760 },
    { month: "Mar", amount: 61000 },
    { month: "Apr", amount: 57500 },
    { month: "May", amount: 66000 },
    { month: "Jun", amount: 62000 },
    { month: "Jul", amount: 71000 },
    { month: "Aug", amount: 65000 },
    { month: "Sep", amount: 74120 },
    { month: "Oct", amount: 70000 },
    { month: "Nov", amount: 67240 },
  ],
  commitments: {
    loans: { count: 3, outstanding: 842600, monthlyEmi: 34250 },
    subscriptions: { count: 6, monthly: 2684 },
    bills: { overdue: 2, upcoming: 12800, paidThisMonth: 24600 },
  },
  activity: [
    { id: 1, description: "Monthly salary", source: "Acme Technologies", category: "Salary", dateISO: "2026-11-05", type: "Income", amount: 120000 },
    { id: 2, description: "House rent", source: "Landlord", category: "Housing", dateISO: "2026-11-05", type: "Expense", amount: 18000 },
    { id: 3, description: "Freelance project", source: "Studio North", category: "Freelance", dateISO: "2026-11-04", type: "Income", amount: 12000 },
    { id: 4, description: "Grocery shopping", source: "Nature's Basket", category: "Food & Dining", dateISO: "2026-11-03", type: "Expense", amount: 3240 },
    { id: 5, description: "Electricity bill", source: "Tata Power", category: "Utilities", dateISO: "2026-11-02", type: "Expense", amount: 1499 },
  ],
};
