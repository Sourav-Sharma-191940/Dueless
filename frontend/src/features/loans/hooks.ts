import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createLoan,
  deleteLoan,
  fetchLoans,
  fetchLoanSummary,
  fetchPayments,
  fetchSchedule,
  fetchUpcomingEmis,
  recordPayment,
  updateLoan,
} from "./api";
import type { LoanEdit, LoanInput, PaymentInput } from "./types";

export const loanKeys = {
  all: ["loans"] as const,
  list: () => [...loanKeys.all, "list"] as const,
  summary: () => [...loanKeys.all, "summary"] as const,
  upcoming: () => [...loanKeys.all, "upcoming"] as const,
  schedule: (loanId: string) => [...loanKeys.all, "schedule", loanId] as const,
  payments: (loanId: string) => [...loanKeys.all, "payments", loanId] as const,
};

export const useLoans = () => useQuery({ queryKey: loanKeys.list(), queryFn: fetchLoans });
export const useLoanSummary = () => useQuery({ queryKey: loanKeys.summary(), queryFn: fetchLoanSummary });
export const useUpcomingEmis = () => useQuery({ queryKey: loanKeys.upcoming(), queryFn: fetchUpcomingEmis });

export function useLoanSchedule(loanId: string | null) {
  return useQuery({
    queryKey: loanKeys.schedule(loanId ?? ""),
    queryFn: () => fetchSchedule(loanId as string),
    enabled: loanId !== null,
  });
}

export function useLoanPayments(loanId: string | null) {
  return useQuery({
    queryKey: loanKeys.payments(loanId ?? ""),
    queryFn: () => fetchPayments(loanId as string),
    enabled: loanId !== null,
  });
}

/** Any change can alter the list, the stat cards, the upcoming EMIs and a schedule: refetch them all. */
function useRefreshAfter<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>, silent = false) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    meta: { silentError: silent },
    // onSettled, not onSuccess: a refused request (409: already recorded) means what is on screen is stale.
    onSettled: () => queryClient.invalidateQueries({ queryKey: loanKeys.all }),
  });
}

// Forms show server errors under their fields, so their mutations skip the global toast.
export const useCreateLoan = () => useRefreshAfter((input: LoanInput) => createLoan(input), true);
export const useUpdateLoan = () =>
  useRefreshAfter(({ id, edit }: { id: string; edit: LoanEdit }) => updateLoan(id, edit), true);
export const useDeleteLoan = () => useRefreshAfter((id: string) => deleteLoan(id));
export const useRecordPayment = () =>
  useRefreshAfter(({ id, input }: { id: string; input: PaymentInput }) => recordPayment(id, input), true);
