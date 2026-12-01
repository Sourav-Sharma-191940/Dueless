import { Card } from "@/shared/ui/primitives";
import { CardHeader } from "@/shared/ui/PageHeader";
import { ColorDot, DonutRing } from "@/shared/ui/DonutChart";
import { Progress } from "@/shared/ui/Progress";
import { formatCurrency } from "@/shared/lib/format";
import type { CategoryAmount } from "../types";
import { withShare } from "../metrics";

export function IncomeSources({ items, total }: { items: CategoryAmount[]; total: number }) {
  const rows = withShare(items);
  return (
    <Card>
      <CardHeader title="Income sources" subtitle="Income composition for the selected period." />
      <div className="flex flex-col items-center gap-5 border-t border-border p-4 sm:flex-row sm:gap-6">
        <DonutRing
          items={items}
          label={`Income by source, ${formatCurrency(total)} in total`}
          className="size-36 sm:size-40"
          holeClassName="inset-4.5"
        >
          <strong className="text-lg tracking-tight">{formatCurrency(total)}</strong>
          <span className="text-3xs text-subtle-foreground">Total income</span>
        </DonutRing>
        <ul className="grid w-full flex-1 gap-3">
          {rows.map((item) => (
            <li key={item.name} className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)_auto] items-center gap-3 text-2xs">
              <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
                <ColorDot color={item.color} />
                <span className="truncate">{item.name}</span>
              </span>
              <Progress value={item.percent} color={item.color} label={`${item.name} share of income`} />
              <strong className="text-right text-foreground">
                {formatCurrency(item.amount)}
                <small className="block text-3xs font-normal text-subtle-foreground">{item.percent}%</small>
              </strong>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
