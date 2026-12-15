import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createPolicy, deletePolicy, fetchPolicies, fetchPolicySummary, payPremium, updatePolicy } from "./api";
import type { PolicyInput } from "./types";

export const insuranceKeys = {
  all: ["insurance"] as const,
  list: () => [...insuranceKeys.all, "list"] as const,
  summary: () => [...insuranceKeys.all, "summary"] as const,
};

export const usePolicies = () => useQuery({ queryKey: insuranceKeys.list(), queryFn: fetchPolicies });
export const usePolicySummary = () => useQuery({ queryKey: insuranceKeys.summary(), queryFn: fetchPolicySummary });

/** Any change can alter the list and the stat cards; the dashboard lists premiums too. */
function useRefreshAfter<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>, silent = false) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    meta: { silentError: silent },
    // onSettled, not onSuccess: a refused request (409: already paid) means what is on screen is stale.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: insuranceKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

// Forms show server errors under their fields, so their mutations skip the global toast.
export const useCreatePolicy = () => useRefreshAfter((input: PolicyInput) => createPolicy(input), true);
export const useUpdatePolicy = () =>
  useRefreshAfter(({ id, input }: { id: string; input: Partial<PolicyInput> }) => updatePolicy(id, input), true);
export const useDeletePolicy = () => useRefreshAfter((id: string) => deletePolicy(id));
export const usePayPremium = () =>
  useRefreshAfter(({ id, dueDate }: { id: string; dueDate: string }) => payPremium(id, dueDate));
