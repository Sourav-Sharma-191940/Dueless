import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addTransaction,
  contribute,
  createHolding,
  deleteHolding,
  fetchHoldings,
  fetchSummary,
  fetchTransactions,
  updateHolding,
} from "./api";
import type { HoldingInput, TransactionInput } from "./types";

export const investmentKeys = {
  all: ["investments"] as const,
  list: () => [...investmentKeys.all, "list"] as const,
  summary: () => [...investmentKeys.all, "summary"] as const,
  transactions: (id: string) => [...investmentKeys.all, "transactions", id] as const,
};

export const useHoldings = () => useQuery({ queryKey: investmentKeys.list(), queryFn: fetchHoldings });
export const useInvestmentSummary = () => useQuery({ queryKey: investmentKeys.summary(), queryFn: fetchSummary });
export const useTransactions = (id: string) =>
  useQuery({ queryKey: investmentKeys.transactions(id), queryFn: () => fetchTransactions(id) });

/** Any change can alter the list, the totals, the ledger and the dashboard's upcoming payments. */
function useRefreshAfter<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>, silent = false) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    meta: { silentError: silent },
    // onSettled, not onSuccess: a refused request (409: already recorded) means what is on screen is stale.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: investmentKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

// Forms show server errors under their fields, so their mutations skip the global toast.
export const useCreateHolding = () => useRefreshAfter((input: HoldingInput) => createHolding(input), true);
export const useUpdateHolding = () =>
  useRefreshAfter(({ id, input }: { id: string; input: Partial<HoldingInput> }) => updateHolding(id, input), true);
export const useDeleteHolding = () => useRefreshAfter((id: string) => deleteHolding(id));
export const useAddTransaction = () =>
  useRefreshAfter(({ id, input }: { id: string; input: TransactionInput }) => addTransaction(id, input), true);
export const useContribute = () =>
  useRefreshAfter(({ id, dueDate }: { id: string; dueDate: string }) => contribute(id, dueDate));
