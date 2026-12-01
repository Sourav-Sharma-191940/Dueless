import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { fetchOverview } from "./api";
import type { DashboardPeriod } from "./types";

export const dashboardKeys = {
  all: ["dashboard"] as const,
  overview: (period: DashboardPeriod) => [...dashboardKeys.all, "overview", period] as const,
};

/** The home page. Changing the chart period keeps the rest on screen while the new series loads. */
export const useOverview = (period: DashboardPeriod) =>
  useQuery({
    queryKey: dashboardKeys.overview(period),
    queryFn: () => fetchOverview(period),
    placeholderData: keepPreviousData,
  });
