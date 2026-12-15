import type { PolicyStatus } from "./types";

export const policyKinds = ["Health", "Term life", "Life / endowment", "Vehicle", "Home", "Travel", "Other"] as const;
export const premiumFrequencies = ["Monthly", "Quarterly", "Half-yearly", "Yearly", "Single"] as const;
export const frequencyLabels: Record<string, string> = { Single: "Single premium" };
export const paymentMethods = ["UPI", "Credit Card", "Debit Card", "Bank Transfer", "Auto-debit", "Cash", "Other"];
export const policyStatuses: PolicyStatus[] = ["Active", "Due soon", "Overdue", "Expiring soon", "Expired", "Matured"];
export const coveredSuggestions = ["Self", "Spouse", "Children", "Parents", "Family", "Friend"];

/** Life policies end in a payout; the rest renew, so paying the premium extends the cover. */
export const lifeKinds: readonly string[] = ["Term life", "Life / endowment"];
