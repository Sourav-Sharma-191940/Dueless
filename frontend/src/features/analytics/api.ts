import { isBackendConfigured, request } from "@/shared/lib/api/client";
import { analyticsFixture, type AnalyticsRange, type AnalyticsReport } from "./data";

/**
 * Analytics data access: the single seam between the UI and the data source.
 * Resolves to `null` when the range has no financial data.
 */
export async function fetchAnalytics(range: AnalyticsRange): Promise<AnalyticsReport | null> {
  if (isBackendConfigured) {
    return request<AnalyticsReport | null>("/analytics", { searchParams: { range } });
  }
  return range === "Custom range" ? null : analyticsFixture;
}
