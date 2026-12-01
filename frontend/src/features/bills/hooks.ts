import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createBill,
  deleteBill,
  fetchBillSummary,
  fetchBills,
  fetchUpcomingBills,
  markBillPaid,
  updateBill,
} from "./api";
import type { BillInput, SummaryPeriod } from "./types";

export const billKeys = {
  all: ["bills"] as const,
  list: () => [...billKeys.all, "list"] as const,
  summary: (period: SummaryPeriod) => [...billKeys.all, "summary", period] as const,
  upcoming: () => [...billKeys.all, "upcoming"] as const,
};

export const useBills = () => useQuery({ queryKey: billKeys.list(), queryFn: fetchBills });
export const useBillSummary = (period: SummaryPeriod) =>
  useQuery({
    queryKey: billKeys.summary(period),
    queryFn: () => fetchBillSummary(period),
    placeholderData: keepPreviousData,
  });
export const useUpcomingBills = () => useQuery({ queryKey: billKeys.upcoming(), queryFn: fetchUpcomingBills });

/** Any change can alter the list, the stat cards and the upcoming payments: refetch them all. */
function useRefreshAfter<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>, silent = false) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    meta: { silentError: silent },
    // onSettled, not onSuccess: a refused request (409: already paid) means what is on screen is stale.
    onSettled: () => queryClient.invalidateQueries({ queryKey: billKeys.all }),
  });
}

// Forms show server errors under their fields, so their mutations skip the global toast.
export const useCreateBill = (silent = false) => useRefreshAfter((input: BillInput) => createBill(input), silent);
export const useUpdateBill = () =>
  useRefreshAfter(({ id, input }: { id: string; input: Partial<BillInput> }) => updateBill(id, input), true);
export const useDeleteBill = () => useRefreshAfter((id: string) => deleteBill(id));
export const useMarkBillPaid = () =>
  useRefreshAfter(({ id, dueDate }: { id: string; dueDate: string }) => markBillPaid(id, dueDate));
