import { request, requestAll } from "@/shared/lib/api/client";
import type { Policy, PolicyInput, PolicySummary } from "./types";

/** Insurance data access: the single seam between the UI and the `/insurance` endpoints. */

export const fetchPolicies = () => requestAll<Policy>("/insurance");
export const fetchPolicySummary = () => request<PolicySummary>("/insurance/summary");
export const createPolicy = (input: PolicyInput) => request<Policy>("/insurance", { method: "POST", body: input });
export const updatePolicy = (id: string, input: Partial<PolicyInput>) =>
  request<Policy>(`/insurance/${id}`, { method: "PATCH", body: input });
export const deletePolicy = (id: string) => request<null>(`/insurance/${id}`, { method: "DELETE" });

/** `dueDate` is the premium being paid, so a repeated request cannot skip a cycle. */
export const payPremium = (id: string, dueDate: string) =>
  request<Policy>(`/insurance/${id}/pay-premium`, { method: "POST", body: { dueDate } });
