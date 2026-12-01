import { request, requestAll } from "@/shared/lib/api/client";
import type {
  Installment,
  Loan,
  LoanEdit,
  LoanInput,
  LoanPayment,
  LoanSummary,
  PaymentInput,
  UpcomingEmi,
} from "./types";

/** Loans data access: the single seam between the UI and the `/loans` endpoints. */

/** A workspace has a handful of loans, so the page loads all of them and filters locally. */
export const fetchLoans = () => requestAll<Loan>("/loans");

export const fetchLoanSummary = () => request<LoanSummary>("/loans/summary");

export const fetchUpcomingEmis = () => request<UpcomingEmi[]>("/loans/upcoming");

export const fetchSchedule = (loanId: string) => request<Installment[]>(`/loans/${loanId}/schedule`);

export const createLoan = (input: LoanInput) => request<Loan>("/loans", { method: "POST", body: input });

export const updateLoan = (id: string, edit: LoanEdit) =>
  request<Loan>(`/loans/${id}`, { method: "PATCH", body: edit });

export const deleteLoan = (id: string) => request<null>(`/loans/${id}`, { method: "DELETE" });

export const fetchPayments = (loanId: string) => request<LoanPayment[]>(`/loans/${loanId}/payments`);

/** Record an EMI, a part payment or a full prepayment. Answers with the updated loan. */
export const recordPayment = (id: string, input: PaymentInput) =>
  request<Loan>(`/loans/${id}/payments`, { method: "POST", body: input });
