import { request, requestAll } from "@/shared/lib/api/client";
import type { Holding, HoldingInput, InvestmentSummary, InvestmentTransaction, TransactionInput } from "./types";

/** Investments data access: the single seam between the UI and the `/investments` endpoints. */

export const fetchHoldings = () => requestAll<Holding>("/investments");
export const fetchSummary = () => request<InvestmentSummary>("/investments/summary");
export const fetchTransactions = (id: string) => request<InvestmentTransaction[]>(`/investments/${id}/transactions`);
export const createHolding = (input: HoldingInput) => request<Holding>("/investments", { method: "POST", body: input });
export const updateHolding = (id: string, input: Partial<HoldingInput>) =>
  request<Holding>(`/investments/${id}`, { method: "PATCH", body: input });
export const deleteHolding = (id: string) => request<null>(`/investments/${id}`, { method: "DELETE" });
export const addTransaction = (id: string, input: TransactionInput) =>
  request<Holding>(`/investments/${id}/transactions`, { method: "POST", body: input });

/** `dueDate` is the instalment being recorded, so a repeated request cannot skip one. */
export const contribute = (id: string, dueDate: string) =>
  request<Holding>(`/investments/${id}/contribute`, { method: "POST", body: { dueDate } });
