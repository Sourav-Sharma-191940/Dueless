import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  completeReminder,
  createReminder,
  deleteReminder,
  fetchReminderSummary,
  fetchReminders,
  snoozeReminder,
  updateReminder,
} from "./api";
import type { ReminderInput } from "./types";

export const reminderKeys = {
  all: ["reminders"] as const,
  list: () => [...reminderKeys.all, "list"] as const,
  summary: () => [...reminderKeys.all, "summary"] as const,
};

export const useReminders = () => useQuery({ queryKey: reminderKeys.list(), queryFn: fetchReminders });
export const useReminderSummary = () =>
  useQuery({ queryKey: reminderKeys.summary(), queryFn: fetchReminderSummary });

/** Any change can alter the list and the counts: refetch both. */
function useRefreshAfter<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>, silent = false) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    meta: { silentError: silent },
    // onSettled, not onSuccess: a refused request (409: already completed) means what is on screen is stale.
    onSettled: () => queryClient.invalidateQueries({ queryKey: reminderKeys.all }),
  });
}

// Forms show server errors under their fields, so their mutations skip the global toast.
export const useCreateReminder = (silent = false) =>
  useRefreshAfter((input: ReminderInput) => createReminder(input), silent);
export const useUpdateReminder = () =>
  useRefreshAfter(({ id, input }: { id: string; input: Partial<ReminderInput> }) => updateReminder(id, input), true);
export const useDeleteReminder = () => useRefreshAfter((id: string) => deleteReminder(id));
export const useCompleteReminder = () =>
  useRefreshAfter(({ id, dueDate }: { id: string; dueDate: string }) => completeReminder(id, dueDate));
export const useSnoozeReminder = () =>
  useRefreshAfter(({ id, days }: { id: string; days: number }) => snoozeReminder(id, days));
