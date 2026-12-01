import { addDaysISO, toISODate } from "./format";

export interface DateRange {
  dateFrom: string;
  dateTo: string;
}

/**
 * Overview periods shared by pages that summarise a time span. "Custom range" is not here:
 * the page supplies its own two dates for it.
 */
export const OVERVIEW_PERIODS = [
  "This week",
  "This month",
  "Last month",
  "Last 3 months",
  "This year",
] as const;
export type OverviewPeriod = (typeof OVERVIEW_PERIODS)[number];

/** The calendar dates a named period covers, as of `now`. Weeks start on Monday. */
export function periodRange(period: OverviewPeriod, now: Date = new Date()): DateRange {
  const year = now.getFullYear();
  const month = now.getMonth();
  switch (period) {
    case "This week": {
      const sinceMonday = (now.getDay() + 6) % 7;
      const monday = toISODate(new Date(year, month, now.getDate() - sinceMonday));
      return { dateFrom: monday, dateTo: addDaysISO(monday, 6) };
    }
    case "This month":
      return { dateFrom: toISODate(new Date(year, month, 1)), dateTo: toISODate(new Date(year, month + 1, 0)) };
    case "Last month":
      return { dateFrom: toISODate(new Date(year, month - 1, 1)), dateTo: toISODate(new Date(year, month, 0)) };
    case "Last 3 months": {
      const today = toISODate(now);
      return { dateFrom: addDaysISO(today, -89), dateTo: today };
    }
    case "This year":
      return { dateFrom: `${year}-01-01`, dateTo: `${year}-12-31` };
  }
}

/** Why a custom range can't be used yet, or null if it is fine. Mirrors the server's limits. */
export function customRangeProblem({ dateFrom, dateTo }: DateRange): string | null {
  if (!dateFrom || !dateTo) return "Choose both dates.";
  if (dateTo < dateFrom) return "The end date must be on or after the start date.";
  const days = (new Date(`${dateTo}T12:00:00`).getTime() - new Date(`${dateFrom}T12:00:00`).getTime()) / 86_400_000;
  return days > 366 ? "Choose a range of at most one year." : null;
}
