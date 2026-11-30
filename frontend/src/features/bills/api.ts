import { isBackendConfigured, request } from "@/shared/lib/api/client";
import { BILLS_TODAY, billFixtures, initialStatus, type Bill } from "./data";

/**
 * Bills data access: the single seam between the UI and the data source.
 * Fixtures today; `/bills` endpoints once NEXT_PUBLIC_API_BASE_URL is set.
 * (Fixture writes are not persisted; the query cache holds the working copy.)
 */
export async function fetchBills(): Promise<Bill[]> {
  if (isBackendConfigured) return request<Bill[]>("/bills");
  return billFixtures;
}

export type NewBill = Omit<Bill, "id" | "status" | "lastPaidISO">;

export async function createBill(input: NewBill): Promise<Bill> {
  if (isBackendConfigured) return request<Bill>("/bills", { method: "POST", body: input });
  return { ...input, id: Date.now(), status: initialStatus(input.dueISO), lastPaidISO: null };
}

export async function updateBill(bill: Bill): Promise<Bill> {
  if (isBackendConfigured) return request<Bill>(`/bills/${bill.id}`, { method: "PATCH", body: bill });
  return bill;
}

export async function markBillPaid(bill: Bill): Promise<Bill> {
  if (isBackendConfigured) return request<Bill>(`/bills/${bill.id}/pay`, { method: "POST" });
  return { ...bill, status: "Paid", lastPaidISO: BILLS_TODAY };
}

export async function deleteBill(id: number): Promise<void> {
  if (isBackendConfigured) await request<null>(`/bills/${id}`, { method: "DELETE" });
}
