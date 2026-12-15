export type DashboardPeriod = "last_3_months" | "last_6_months" | "this_year";
export type PaymentKind = "Loan EMI" | "Bill" | "Subscription" | "Insurance" | "Investment";
export type PaymentStatus = "Overdue" | "Due soon" | "Upcoming";

export interface UpcomingPayment {
  kind: PaymentKind;
  id: string;
  title: string;
  meta: string;
  /** "YYYY-MM-DD" */
  dueDate: string;
  amount: number;
  status: PaymentStatus;
}

export interface ActivityItem {
  id: string;
  description: string;
  source: string;
  category: string;
  date: string;
  type: "Income" | "Expense";
  amount: number;
}

export interface DocumentAlert {
  id: string;
  title: string;
  category: string;
  expiresOn: string;
  /** Negative once expired. */
  days: number;
  status: "Expired" | "Expiring soon";
}

export interface Overview {
  expenses: {
    /** Spent so far this month. */
    thisMonth: number;
    /** % against the same days of last month; null when last month had nothing. */
    change: number | null;
  };
  upcoming: {
    total: number;
    count: number;
    /** The first few, soonest first. */
    items: UpcomingPayment[];
    windowDays: number;
  };
  loans: { outstanding: number; paidThisMonth: number };
  subscriptions: { monthly: number; renewalsThisWeek: number };
  spending: {
    total: number;
    change: number | null;
    series: { month: string; amount: number }[];
  };
  categories: { total: number; items: { name: string; amount: number }[] };
  recentActivity: ActivityItem[];
  documentAlerts: DocumentAlert[];
}
