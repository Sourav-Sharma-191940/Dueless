import { BarChart3 } from "lucide-react";
import { EmptyState } from "@/shared/ui/layout";
import { Skeleton } from "@/shared/ui/Skeleton";
import { formatCompactCurrency, formatCurrency } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import type { MonthlyFlow } from "../types";
import { axisTicks, niceCeil } from "@/shared/lib/chart";

export const flowSeries = [
  { key: "income", label: "Income", className: "bg-primary-accent" },
  { key: "expenses", label: "Expenses", className: "bg-chart-rose" },
  { key: "savings", label: "Savings", className: "bg-success" },
] as const;

/** Legend for the three series. */
export function FlowLegend() {
  return (
    <ul className="flex flex-wrap items-center gap-3 text-2xs text-muted-foreground">
      {flowSeries.map((item) => (
        <li key={item.key} className="flex items-center gap-1.5">
          <i aria-hidden className={cn("size-1.75 rounded-xs", item.className)} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

/** Grouped bars: income, expenses and savings for each month. */
export function IncomeExpenseChart({
  monthly,
  loading,
}: {
  monthly: MonthlyFlow[] | null;
  loading: boolean;
}) {
  if (loading) {
    return (
      <div role="status" aria-label="Loading chart" className="flex h-55 items-end gap-4 p-2">
        {[60, 75, 68, 82, 90, 85].map((height, index) => (
          <Skeleton key={index} className="flex-1" style={{ height: `${height}%` }} />
        ))}
      </div>
    );
  }
  if (!monthly || monthly.length === 0) {
    return (
      <EmptyState
        compact
        icon={BarChart3}
        title="No financial data available"
        description="Choose a different date range to view income, expenses, and savings."
        className="border-t-0"
      />
    );
  }

  const rows = monthly.map((item) => ({ ...item, savings: item.income - item.expenses }));
  const max = niceCeil(Math.max(...rows.map((row) => Math.max(row.income, row.expenses, row.savings))));
  const pct = (value: number) => `${Math.max(0, (value / max) * 100)}%`;

  return (
    <div className="flex h-55 sm:h-62.5">
      <div aria-hidden className="flex w-11 flex-col justify-between pb-5.5 text-3xs text-subtle-foreground">
        {axisTicks(max).map((tick) => (
          <span key={tick}>{formatCompactCurrency(tick)}</span>
        ))}
      </div>
      <div className="relative flex-1">
        <div aria-hidden className="absolute inset-x-0 top-0 bottom-5.5 flex flex-col justify-between">
          {axisTicks(max).map((tick) => (
            <i key={tick} className="border-t border-dashed border-border" />
          ))}
        </div>
        <div className="absolute inset-x-0 top-0 bottom-5.5 flex">
          {rows.map((row) => (
            <div
              key={row.month}
              tabIndex={0}
              aria-label={`${row.month}: income ${formatCurrency(row.income)}, expenses ${formatCurrency(row.expenses)}, savings ${formatCurrency(row.savings)}`}
              className="group relative flex h-full flex-1 items-end justify-center gap-0.75 rounded-sm outline-none focus-visible:bg-primary-soft hover:bg-muted sm:gap-1"
            >
              {flowSeries.map((item) => (
                <span
                  key={item.key}
                  className={cn("w-2.5 rounded-t-xs sm:w-4", item.className)}
                  style={{ height: pct(row[item.key]) }}
                />
              ))}
              <div className="pointer-events-none absolute top-0 left-1/2 z-10 hidden w-40 -translate-x-1/2 rounded-md border border-border bg-popover p-2.5 text-2xs shadow-menu group-hover:block group-focus-visible:block">
                <strong className="mb-1.5 block text-xs">{row.month}</strong>
                {flowSeries.map((item) => (
                  <span key={item.key} className="flex items-center justify-between gap-2 py-0.5 text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <i aria-hidden className={cn("size-1.75 rounded-xs", item.className)} />
                      {item.label}
                    </span>
                    <b className="text-foreground">{formatCurrency(row[item.key])}</b>
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div aria-hidden className="absolute inset-x-0 bottom-0 flex text-3xs text-subtle-foreground">
          {rows.map((row) => (
            <span key={row.month} className="flex-1 text-center">
              {row.month}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
