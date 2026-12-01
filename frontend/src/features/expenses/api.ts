import { request, requestAll, requestWithMeta } from "@/shared/lib/api/client";
import type { PaginationMeta } from "@/shared/lib/api/types";
import type {
  Transaction,
  TransactionFilters,
  TransactionInput,
  TransactionSummary,
} from "./types";

/** Expenses data access: the single seam between the UI and the `/transactions` endpoints. */

export interface TransactionPage {
  rows: Transaction[];
  pagination: PaginationMeta;
}

export async function fetchTransactions(filters: TransactionFilters): Promise<TransactionPage> {
  const { data, meta } = await requestWithMeta<Transaction[]>("/transactions", {
    searchParams: { ...filters },
  });
  const pagination = meta?.pagination ?? { page: 1, pageSize: data.length, total: data.length, totalPages: 1 };
  return { rows: data, pagination };
}

/** Every transaction matching the filters, for CSV export. */
export const fetchAllTransactions = (filters: TransactionFilters) =>
  requestAll<Transaction>("/transactions", { ...filters, page: undefined, pageSize: undefined });

export const fetchSummary = (dateFrom: string, dateTo: string) =>
  request<TransactionSummary>("/transactions/summary", { searchParams: { dateFrom, dateTo } });

export const fetchCategories = () => request<string[]>("/transactions/categories");

export const createTransaction = (input: TransactionInput) =>
  request<Transaction>("/transactions", { method: "POST", body: input });

export const updateTransaction = (id: string, input: Partial<TransactionInput>) =>
  request<Transaction>(`/transactions/${id}`, { method: "PATCH", body: input });

export const deleteTransaction = (id: string) =>
  request<null>(`/transactions/${id}`, { method: "DELETE" });
