import { useQuery } from "@tanstack/react-query";
import { fetchAnalytics } from "./api";
import type { AnalyticsRange } from "./data";

export const analyticsKeys = {
  all: ["analytics"] as const,
  report: (range: AnalyticsRange) => [...analyticsKeys.all, "report", range] as const,
};

export function useAnalytics(range: AnalyticsRange) {
  return useQuery({ queryKey: analyticsKeys.report(range), queryFn: () => fetchAnalytics(range) });
}
