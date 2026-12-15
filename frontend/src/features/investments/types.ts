/** Always derived by the server from the dates; never stored or set by the client. */
export type HoldingStatus = "Active" | "Due soon" | "Overdue" | "Maturing soon" | "Matured" | "Closed";

export interface Holding {
  id: string;
  kind: string;
  name: string;
  institution: string;
  /** Folio, account or certificate number. Never a card number. */
  reference: string;
  /** Whose it is, free text. */
  owner: string;
  interestRate: number | null;
  startDate: string | null;
  maturityDate: string | null;
  /** The value the user entered; null until they enter one. Dueless has no price feed. */
  currentValue: number | null;
  valueAsOf: string | null;
  contribution: number | null;
  contributionFrequency: string;
  nextContributionDate: string | null;
  daysUntilContribution: number | null;
  reminderEnabled: boolean;
  closedOn: string | null;
  notes: string;
  status: HoldingStatus;
  /** Money put in, taken out, and earned (dividends, interest), from the ledger. */
  invested: number;
  withdrawn: number;
  income: number;
  /** The user's current value, or what is still in it at cost when none was entered. */
  value: number;
  gain: number;
  gainPercent: number | null;
  createdAt: string;
}

export interface HoldingInput {
  kind: string;
  name: string;
  institution?: string;
  reference?: string;
  owner?: string;
  interestRate: number | null;
  startDate: string | null;
  maturityDate: string | null;
  contribution: number | null;
  contributionFrequency: string;
  nextContributionDate: string | null;
  reminderEnabled: boolean;
  notes?: string;
  currentValue?: number | null;
  closedOn?: string | null;
}

export type TransactionKind = "Invest" | "SIP" | "Withdraw" | "Maturity" | "Income";

export interface InvestmentTransaction {
  id: string;
  kind: TransactionKind;
  amount: number;
  date: string;
  units: number | null;
  note: string;
  createdAt: string;
}

export interface TransactionInput {
  kind: TransactionKind;
  amount: number;
  date: string;
  units?: number | null;
  note?: string;
}

export interface AllocationSlice {
  kind: string;
  value: number;
}

export interface InvestmentSummary {
  holdingCount: number;
  invested: number;
  currentValue: number;
  gain: number;
  gainPercent: number | null;
  monthlyCommitment: number;
  maturingSoon: number;
  allocation: AllocationSlice[];
}
