import { request } from "@/shared/lib/api/client";
import { colorForRank } from "@/shared/lib/chart";
import { rangeKeys } from "./constants";
import type { AnalyticsQuery, AnalyticsReport, CategoryAmount } from "./types";

type WithoutColor<T> = Omit<T, "color">;
type ServerReport = Omit<AnalyticsReport, "spending" | "incomeSources"> & {
  spending: WithoutColor<CategoryAmount>[];
  incomeSources: WithoutColor<CategoryAmount>[];
};

/** Colours are a display choice: the biggest slice gets the first colour, the folded tail is grey. */
const withColors = (items: WithoutColor<CategoryAmount>[]): CategoryAmount[] =>
  items.map((item, index) => ({
    ...item,
    color: item.name === "Other" || item.name === "Other income" ? "slate" : colorForRank(index),
  }));

/**
 * Analytics data access: the single seam between the UI and `/analytics`.
 * Resolves to `null` when nothing is recorded in the range.
 */
export async function fetchAnalytics(query: AnalyticsQuery): Promise<AnalyticsReport | null> {
  const report = await request<ServerReport | null>("/analytics", {
    searchParams: { range: rangeKeys[query.range], dateFrom: query.dateFrom, dateTo: query.dateTo },
  });
  if (!report) return null;
  return { ...report, spending: withColors(report.spending), incomeSources: withColors(report.incomeSources) };
}
