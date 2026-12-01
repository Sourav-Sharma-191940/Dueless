import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createTransaction,
  deleteTransaction,
  fetchCategories,
  fetchSummary,
  fetchTransactions,
  updateTransaction,
} from "./api";
import type { Transaction, TransactionFilters, TransactionInput } from "./types";

export const transactionKeys = {
  all: ["transactions"] as const,
  list: (filters: TransactionFilters) => [...transactionKeys.all, "list", filters] as const,
  summary: (dateFrom: string, dateTo: string) => [...transactionKeys.all, "summary", dateFrom, dateTo] as const,
  categories: () => [...transactionKeys.all, "categories"] as const,
};

/** One page of transactions. The previous page stays on screen while the next one loads. */
export function useTransactions(filters: TransactionFilters) {
  return useQuery({
    queryKey: transactionKeys.list(filters),
    queryFn: () => fetchTransactions(filters),
    placeholderData: keepPreviousData,
  });
}

export function useTransactionSummary(dateFrom: string, dateTo: string, enabled = true) {
  return useQuery({
    queryKey: transactionKeys.summary(dateFrom, dateTo),
    queryFn: () => fetchSummary(dateFrom, dateTo),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export const useTransactionCategories = () =>
  useQuery({ queryKey: transactionKeys.categories(), queryFn: fetchCategories });

/** Any change can alter the list, the totals and the category list, so refetch all of them. */
function useRefreshAfter<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>, silent = false) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    meta: { silentError: silent },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: transactionKeys.all }),
  });
}

export const useCreateTransaction = () => useRefreshAfter((input: TransactionInput) => createTransaction(input), true);

export const useUpdateTransaction = () =>
  useRefreshAfter(({ id, input }: { id: string; input: TransactionInput }) => updateTransaction(id, input), true);

export const useDeleteTransaction = () => useRefreshAfter((id: string) => deleteTransaction(id));

export const useDuplicateTransaction = () =>
  useRefreshAfter((tx: Transaction) =>
    createTransaction({
      type: tx.type,
      amount: tx.amount,
      description: `${tx.description} (copy)`,
      merchant: tx.merchant,
      category: tx.category,
      paymentMethod: tx.paymentMethod,
      date: tx.date,
      notes: tx.notes,
    }),
  );
