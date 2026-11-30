import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createBill, deleteBill, fetchBills, markBillPaid, updateBill, type NewBill } from "./api";
import type { Bill } from "./data";

export const billKeys = {
  all: ["bills"] as const,
  list: () => [...billKeys.all, "list"] as const,
};

export function useBills() {
  return useQuery({ queryKey: billKeys.list(), queryFn: fetchBills });
}

/** Run `change` over the cached list after a successful mutation. */
function useListMutation<TInput, TResult>(
  mutationFn: (input: TInput) => Promise<TResult>,
  change: (list: Bill[], result: TResult, input: TInput) => Bill[],
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (result, input) => {
      queryClient.setQueryData<Bill[]>(billKeys.list(), (current) => change(current ?? [], result, input));
    },
  });
}

const replace = (list: Bill[], next: Bill) => list.map((item) => (item.id === next.id ? next : item));

export const useCreateBill = () =>
  useListMutation((input: NewBill) => createBill(input), (list, created) => [...list, created]);

export const useUpdateBill = () => useListMutation(updateBill, (list, saved) => replace(list, saved));

export const useMarkBillPaid = () => useListMutation(markBillPaid, (list, paid) => replace(list, paid));

export const useDeleteBill = () =>
  useListMutation(
    (id: number) => deleteBill(id),
    (list, _result, id) => list.filter((item) => item.id !== id),
  );
