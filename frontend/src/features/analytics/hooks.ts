import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { fetchAnalytics } from "./api";
import type { AnalyticsQuery } from "./types";

export const analyticsKeys = {
  all: ["analytics"] as const,
  report: (query: AnalyticsQuery) => [...analyticsKeys.all, "report", query] as const,
};

/** The report for a range. `enabled` is false while a custom range is still being chosen. */
export function useAnalytics(query: AnalyticsQuery, enabled = true) {
  return useQuery({
    queryKey: analyticsKeys.report(query),
    queryFn: () => fetchAnalytics(query),
    enabled,
    placeholderData: keepPreviousData,
  });
}
