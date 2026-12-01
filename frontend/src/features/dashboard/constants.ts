import type { DashboardPeriod } from "./types";

export const periods: { label: string; value: DashboardPeriod }[] = [
  { label: "Last 3 months", value: "last_3_months" },
  { label: "Last 6 months", value: "last_6_months" },
  { label: "This year", value: "this_year" },
];
