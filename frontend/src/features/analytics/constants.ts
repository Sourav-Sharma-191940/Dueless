/** The ranges the user can pick, and what the API calls each. */
export const rangeKeys = {
  "This month": "this_month",
  "Last month": "last_month",
  "Last 3 months": "last_3_months",
  "Last 6 months": "last_6_months",
  "This year": "this_year",
  "Custom range": "custom",
} as const;

export type AnalyticsRange = keyof typeof rangeKeys;
export const analyticsRanges = Object.keys(rangeKeys) as AnalyticsRange[];
