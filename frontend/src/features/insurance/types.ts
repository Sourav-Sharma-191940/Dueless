/** Always derived by the server from the dates; never stored or set by the client. */
export type PolicyStatus = "Active" | "Due soon" | "Overdue" | "Expiring soon" | "Expired" | "Matured";

export interface Policy {
  id: string;
  kind: string;
  insurer: string;
  planName: string;
  policyNumber: string;
  /** Who is covered, free text: "Self, Spouse". */
  insured: string;
  policyholder: string;
  nominee: string;
  sumAssured: number | null;
  premium: number;
  premiumFrequency: string;
  /** "YYYY-MM-DD", or null for a single-premium policy and once every premium is paid. */
  nextPremiumDue: string | null;
  /** Negative when the premium is late; null when no premium is due. */
  daysUntilDue: number | null;
  premiumEndDate: string | null;
  startDate: string | null;
  /** Cover valid until (renewal date of a health policy, maturity of a life one). */
  endDate: string | null;
  status: PolicyStatus;
  paymentMethod: string;
  reminderEnabled: boolean;
  lastPaidOn: string | null;
  notes: string;
  createdAt: string;
}

export interface PolicyInput {
  kind: string;
  insurer: string;
  planName?: string;
  policyNumber?: string;
  insured?: string;
  policyholder?: string;
  nominee?: string;
  sumAssured: number | null;
  premium: number;
  premiumFrequency: string;
  nextPremiumDue: string | null;
  premiumEndDate: string | null;
  startDate: string | null;
  endDate: string | null;
  paymentMethod?: string;
  reminderEnabled: boolean;
  notes?: string;
}

export interface PolicySummary {
  activeCount: number;
  yearlyPremium: number;
  lifeCover: number;
  healthCover: number;
  dueIn30Days: number;
  attentionCount: number;
  paidThisYear: number;
}
