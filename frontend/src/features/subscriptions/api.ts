import { request, requestAll } from "@/shared/lib/api/client";
import type { Subscription, SubscriptionInput, SubscriptionSummary } from "./types";

/** Subscriptions data access: the single seam between the UI and the `/subscriptions` endpoints. */

/** A workspace has tens of subscriptions, so the page loads all of them and filters locally. */
export const fetchSubscriptions = () => requestAll<Subscription>("/subscriptions");

export const fetchSubscriptionSummary = () => request<SubscriptionSummary>("/subscriptions/summary");

export const fetchUpcomingRenewals = () => request<Subscription[]>("/subscriptions/upcoming");

export const createSubscription = (input: SubscriptionInput) =>
  request<Subscription>("/subscriptions", { method: "POST", body: input });

export const updateSubscription = (id: string, input: Partial<SubscriptionInput>) =>
  request<Subscription>(`/subscriptions/${id}`, { method: "PATCH", body: input });

export const deleteSubscription = (id: string) => request<null>(`/subscriptions/${id}`, { method: "DELETE" });

/** `renewalDate` is the renewal being paid, so a repeated request cannot skip a billing cycle. */
export const markSubscriptionPaid = (id: string, renewalDate: string) =>
  request<Subscription>(`/subscriptions/${id}/mark-paid`, { method: "POST", body: { renewalDate } });
