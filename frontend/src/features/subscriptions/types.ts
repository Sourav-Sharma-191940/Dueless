export type SubscriptionStatus = "Active" | "Trial" | "Paused" | "Cancelled";
export type BillingFrequency = "Weekly" | "Monthly" | "Quarterly" | "Yearly";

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
  /** "YYYY-MM-DD" */
  startDate: string;
  renewalDate: string;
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
  startDate: string;
  renewalDate: string;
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
