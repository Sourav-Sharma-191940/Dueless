import { request } from "@/shared/lib/api/client";
import type { DashboardPeriod, Overview } from "./types";

/** Dashboard data access: one request for everything the home page shows. */
export const fetchOverview = (period: DashboardPeriod) =>
  request<Overview>("/dashboard", { searchParams: { period } });
