export type SubscriptionStatus = "Active" | "Trial" | "Paused" | "Cancelled";
export type BillingFrequency = "Weekly" | "Monthly" | "Quarterly" | "Yearly" | "Custom";
export type IntervalUnit = "Days" | "Weeks" | "Months";

export interface Subscription {
  id: string;
  name: string;
  /** Derived from the name by the server. */
  initials: string;
  /** Derived from the name by the server; "generic" when there is no brand colour. */
  brand: string;
  category: string;
  plan: string;
  amount: number;
  frequency: BillingFrequency;
  /** "Every N units"; set only when `frequency` is "Custom". */
  intervalCount: number | null;
  intervalUnit: IntervalUnit | "";
  /** "Monthly", or for a custom cycle "Every 28 days". */
  cycleLabel: string;
  /** Mobile number, subscriber ID or consumer number. */
  accountNumber: string;
  forWhom: string;
  /** "YYYY-MM-DD" */
  startDate: string;
  renewalDate: string;
  /** Nothing is due after this date. */
  endDate: string | null;
  /** Running, with a payment still to come. */
  paymentDue: boolean;
  /** The end date has passed. */
  ended: boolean;
  /** Days until the renewal; negative once the date has passed without a payment being recorded. */
  renewalInDays: number;
  /** What the user set. "Expiring soon" is not a status: see `expiringSoon`. */
  status: SubscriptionStatus;
  expiringSoon: boolean;
  paymentMethod: string;
  paymentAccount: string;
  website: string;
  reminderEnabled: boolean;
  reminderTiming: string;
  notes: string;
  lastPaidOn: string | null;
  createdAt: string;
}

export interface SubscriptionInput {
  name: string;
  category: string;
  plan?: string;
  amount: number;
  frequency: BillingFrequency;
  intervalCount: number | null;
  intervalUnit: IntervalUnit | "";
  accountNumber?: string;
  forWhom?: string;
  startDate: string;
  renewalDate: string;
  endDate: string | null;
  status: SubscriptionStatus;
  paymentMethod?: string;
  paymentAccount?: string;
  website?: string;
  reminderEnabled: boolean;
  reminderTiming: string;
  notes?: string;
}

export interface SubscriptionSummary {
  monthlyEstimate: number;
  annualProjection: number;
  next30Days: number;
  upcomingCount: number;
  activeCount: number;
  pausedCount: number;
  windowDays: number;
}
