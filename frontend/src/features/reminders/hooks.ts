import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createReminder,
  deleteReminder,
  fetchReminders,
  setReminderStatus,
  updateReminder,
  type NewReminder,
} from "./api";
import type { Reminder, ReminderStatus } from "./data";

export const reminderKeys = {
  all: ["reminders"] as const,
  list: () => [...reminderKeys.all, "list"] as const,
};

export function useReminders() {
  return useQuery({ queryKey: reminderKeys.list(), queryFn: fetchReminders });
}

/** Run `change` over the cached list after a successful mutation. */
function useListMutation<TInput, TResult>(
  mutationFn: (input: TInput) => Promise<TResult>,
  change: (list: Reminder[], result: TResult, input: TInput) => Reminder[],
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (result, input) => {
      queryClient.setQueryData<Reminder[]>(reminderKeys.list(), (current) =>
        change(current ?? [], result, input),
      );
    },
  });
}

const replace = (list: Reminder[], next: Reminder) =>
  list.map((item) => (item.id === next.id ? next : item));

export const useCreateReminder = () =>
  useListMutation((input: NewReminder) => createReminder(input), (list, created) => [...list, created]);

export const useUpdateReminder = () =>
  useListMutation(updateReminder, (list, saved) => replace(list, saved));

export const useSetReminderStatus = () =>
  useListMutation(
    ({ reminder, status }: { reminder: Reminder; status: ReminderStatus }) =>
      setReminderStatus(reminder, status),
    (list, saved) => replace(list, saved),
  );

export const useDeleteReminder = () =>
  useListMutation(
    (id: number) => deleteReminder(id),
    (list, _result, id) => list.filter((item) => item.id !== id),
  );
