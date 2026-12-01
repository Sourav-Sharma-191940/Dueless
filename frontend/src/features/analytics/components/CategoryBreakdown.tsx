import { BarChart3 } from "lucide-react";
import { Card } from "@/shared/ui/primitives";
import { CardHeader } from "@/shared/ui/PageHeader";
import { ColorDot, DonutRing } from "@/shared/ui/DonutChart";
import { EmptyState } from "@/shared/ui/layout";
import { Progress } from "@/shared/ui/Progress";
import { formatCurrency } from "@/shared/lib/format";
import type { CategoryAmount } from "../types";
import { withShare } from "../metrics";
import { ChangeBadge } from "./ChangeBadge";

/** Expense distribution: donut plus a legend with each category's share. */
export function SpendingBreakdown({ items, total }: { items: CategoryAmount[]; total: number }) {
  const rows = withShare(items);
  return (
    <Card>
      <CardHeader title="Where your money goes" subtitle="Expense distribution by category." />
      <div className="flex flex-col items-center gap-5 border-t border-border p-4 sm:flex-row sm:gap-6">
        <DonutRing
          items={items}
          label={`Expenses by category, ${formatCurrency(total)} in total`}
          className="size-36 sm:size-40"
          holeClassName="inset-4.5"
        >
          <strong className="text-lg tracking-tight">{formatCurrency(total)}</strong>
          <span className="text-3xs text-subtle-foreground">Total expenses</span>
        </DonutRing>
        <ul className="grid w-full flex-1 gap-2.5">
          {rows.map((item) => (
            <li key={item.name} className="grid grid-cols-[0.4375rem_minmax(0,1fr)_auto] items-center gap-2 text-2xs">
              <ColorDot color={item.color} />
              <span className="flex min-w-0 flex-col text-muted-foreground">
                <span className="truncate">{item.name}</span>
                <small className="text-3xs text-subtle-foreground">{item.percent}% of spending</small>
              </span>
              <strong className="text-foreground">{formatCurrency(item.amount)}</strong>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

/** Category sizes with their change versus the previous period. */
export function CategoryComparison({ items, enabled }: { items: CategoryAmount[]; enabled: boolean }) {
  const top = items.slice(0, 6);
  const max = Math.max(...top.map((item) => item.amount));
  return (
    <Card>
      <CardHeader
        title="Category comparison"
        subtitle={
          enabled ? "Change from the previous period." : "Enable comparison to see period-over-period change."
        }
      />
      {enabled ? (
        <ul className="grid gap-3.5 border-t border-border p-4">
          {top.map((item) => (
            <li key={item.name} className="grid grid-cols-[6rem_minmax(0,1fr)_4.5rem] items-center gap-3 text-2xs sm:grid-cols-[7rem_minmax(0,1fr)_4.5rem]">
              <span className="truncate text-muted-foreground">{item.name}</span>
              <Progress
                value={(item.amount / max) * 100}
                label={`${item.name} spending relative to the largest category`}
                color={item.change == null ? "slate" : item.change > 0 ? "rose" : "emerald"}
              />
              <span className="justify-self-end">
                {item.change == null ? (
                  <span className="text-3xs text-subtle-foreground">New</span>
                ) : (
                  <ChangeBadge value={item.change} lowerIsBetter />
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          compact
          icon={BarChart3}
          title="Comparison is turned off"
          description="Turn on comparison above to review category changes."
        />
      )}
    </Card>
  );
}
