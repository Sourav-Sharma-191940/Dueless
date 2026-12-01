import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createSubscription,
  deleteSubscription,
  fetchSubscriptionSummary,
  fetchSubscriptions,
  fetchUpcomingRenewals,
  markSubscriptionPaid,
  updateSubscription,
} from "./api";
import type { SubscriptionInput } from "./types";

export const subscriptionKeys = {
  all: ["subscriptions"] as const,
  list: () => [...subscriptionKeys.all, "list"] as const,
  summary: () => [...subscriptionKeys.all, "summary"] as const,
  upcoming: () => [...subscriptionKeys.all, "upcoming"] as const,
};

export const useSubscriptions = () => useQuery({ queryKey: subscriptionKeys.list(), queryFn: fetchSubscriptions });
export const useSubscriptionSummary = () =>
  useQuery({ queryKey: subscriptionKeys.summary(), queryFn: fetchSubscriptionSummary });
export const useUpcomingRenewals = () =>
  useQuery({ queryKey: subscriptionKeys.upcoming(), queryFn: fetchUpcomingRenewals });

/** Any change can alter the list, the stat cards and the upcoming renewals: refetch them all. */
function useRefreshAfter<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>, silent = false) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    meta: { silentError: silent },
    // onSettled, not onSuccess: a refused request (409: already recorded) means what is on screen is stale.
    onSettled: () => queryClient.invalidateQueries({ queryKey: subscriptionKeys.all }),
  });
}

// Forms show server errors under their fields, so their mutations skip the global toast.
export const useCreateSubscription = () =>
  useRefreshAfter((input: SubscriptionInput) => createSubscription(input), true);
export const useUpdateSubscription = (silent = false) =>
  useRefreshAfter(
    ({ id, input }: { id: string; input: Partial<SubscriptionInput> }) => updateSubscription(id, input),
    silent,
  );
export const useDeleteSubscription = () => useRefreshAfter((id: string) => deleteSubscription(id));
export const useMarkSubscriptionPaid = () =>
  useRefreshAfter(({ id, renewalDate }: { id: string; renewalDate: string }) =>
    markSubscriptionPaid(id, renewalDate),
  );
