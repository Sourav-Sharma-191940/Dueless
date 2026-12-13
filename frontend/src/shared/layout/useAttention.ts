import { useQuery } from "@tanstack/react-query";
import { request, requestAll } from "@/shared/lib/api/client";

/*
 * What needs the user's attention right now, for the sidebar badge and the bell menu.
 * It reads the reminders endpoints directly (shared code may not import features) and uses the
 * same query keys as the reminders feature, so completing or snoozing there refreshes these too.
 */

interface AttentionSummary {
  overdue: number;
  dueToday: number;
}

export interface AttentionItem {
  id: string;
  title: string;
  category: string;
  dueDate: string;
  status: string;
}

export function useAttention() {
  const summary = useQuery({
    queryKey: ["reminders", "summary"],
    queryFn: () => request<AttentionSummary>("/reminders/summary"),
  });
  const list = useQuery({
    queryKey: ["reminders", "list"],
    queryFn: () => requestAll<AttentionItem>("/reminders"),
  });
  const items = (list.data ?? []).filter((item) => item.status === "Overdue" || item.status === "Due today");
  return {
    /** Overdue plus due today; 0 while loading, so no badge shows. */
    count: summary.data ? summary.data.overdue + summary.data.dueToday : 0,
    items,
  };
}
