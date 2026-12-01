export type LoanStatus = "Active" | "Closed";
export type InstallmentStatus = "Paid" | "Due soon" | "Upcoming" | "Overdue";

export interface Loan {
  id: string;
  /** The lender's own reference (account / agreement number). Empty when not given. */
  loanNumber: string;
  name: string;
  lender: string;
  type: string;
  loanAmount: number;
  /** Fees the lender added to the loan. Repaid with it. */
  serviceCharge: number;
  /** Interest over the whole loan, as the lender states it. Zorvo never works this out. */
  totalInterest: number;
  /** Loan amount + service charge + total interest: everything that must be repaid. */
  totalPayable: number;
  /** For reference only; takes no part in any calculation. */
  interestRate: number | null;
  emiAmount: number;
  /** What is still to repay. */
  outstandingAmount: number;
  /** "YYYY-MM-DD" */
  startDate: string;
  /** Due date of the last installment. */
  endDate: string | null;
  tenureMonths: number | null;
  /** Due date of the next unpaid installment; null once the loan is closed. */
  nextDueDate: string | null;
  nextInstallmentNumber: number | null;
  nextInstallmentAmount: number | null;
  remainingInstallments: number;
  /** Fees paid on part payments and prepayments, on top of the loan. */
  feesPaid: number;
  /** Whole percent of the total payable repaid. */
  progress: number;
  status: LoanStatus;
  notes: string;
  createdAt: string;
}

/** What the add form sends. The amounts define the schedule, so they cannot be edited later. */
export interface LoanInput {
  loanNumber?: string;
  name: string;
  lender: string;
  type: string;
  loanAmount: number;
  serviceCharge?: number;
  totalInterest?: number;
  interestRate?: number | null;
  emiAmount: number;
  /** What is still to repay today. Left out, it is the whole total payable. */
  outstandingAmount?: number;
  startDate: string;
  /** Due date of the first installment still to be paid. */
  nextDueDate: string;
  notes?: string;
}

/** The only fields that can change after a loan is added. */
export interface LoanEdit {
  loanNumber?: string;
  name?: string;
  lender?: string;
  type?: string;
  interestRate?: number | null;
  notes?: string;
}

export interface Installment {
  id: string;
  number: number;
  dueDate: string;
  total: number;
  /** What is still to repay once this installment is paid. */
  balanceAfter: number;
  paidOn: string | null;
  status: InstallmentStatus;
}

export type PaymentKind = "EMI" | "Part payment" | "Full prepayment";
/** After a part payment: keep the EMI and finish sooner, or keep the end date and pay less a month. */
export type PartPaymentMode = "reduce_tenure" | "reduce_emi";

export interface LoanPayment {
  id: string;
  kind: PaymentKind;
  amount: number;
  /** A charge the lender made for the payment, paid on top of `amount`. */
  fee: number;
  paidOn: string;
  installmentNumber: number | null;
  paymentMethod: string;
  reference: string;
  notes: string;
  outstandingAfter: number;
  createdAt: string;
}

interface PaymentDetails {
  paidOn: string;
  paymentMethod?: string;
  reference?: string;
  notes?: string;
}

export type PaymentInput =
  | (PaymentDetails & {
      kind: "EMI";
      /** The installment the user believes is next; the server refuses if it is not. */
      installmentNumber: number;
    })
  | (PaymentDetails & {
      kind: "Part payment";
      amount: number;
      mode: PartPaymentMode;
      fee?: number;
      /** The balance the user is looking at; the server refuses if it has changed. */
      expectedOutstanding: number;
    })
  | (PaymentDetails & {
      kind: "Full prepayment";
      fee?: number;
      expectedOutstanding: number;
    });

export interface LoanSummary {
  activeLoans: number;
  totalOutstanding: number;
  monthlyEmi: number;
  totalRepaid: number;
  upcomingCount: number;
  upcomingAmount: number;
  windowDays: number;
}

export interface UpcomingEmi {
  loanId: string;
  loanName: string;
  lender: string;
  installmentNumber: number;
  dueDate: string;
  amount: number;
  status: InstallmentStatus;
}
