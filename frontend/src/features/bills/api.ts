import { request, requestAll } from "@/shared/lib/api/client";
import type { Bill, BillInput, BillSummary, SummaryPeriod } from "./types";

/** Bills data access: the single seam between the UI and the `/bills` endpoints. */

/** A workspace has tens of bills, so the page loads all of them and filters locally. */
export const fetchBills = () => requestAll<Bill>("/bills");

export const fetchBillSummary = (period: SummaryPeriod) =>
  request<BillSummary>("/bills/summary", { searchParams: { period } });

export const fetchUpcomingBills = () => request<Bill[]>("/bills/upcoming");

export const createBill = (input: BillInput) => request<Bill>("/bills", { method: "POST", body: input });

export const updateBill = (id: string, input: Partial<BillInput>) =>
  request<Bill>(`/bills/${id}`, { method: "PATCH", body: input });

export const deleteBill = (id: string) => request<null>(`/bills/${id}`, { method: "DELETE" });

/** `dueDate` is the due date being paid, so a repeated request cannot skip a billing cycle. */
export const markBillPaid = (id: string, dueDate: string) =>
  request<Bill>(`/bills/${id}/mark-paid`, { method: "POST", body: { dueDate } });
