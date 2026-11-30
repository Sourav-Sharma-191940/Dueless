import { TrendingDown, TrendingUp, WalletCards } from "lucide-react";
import { Badge, Card } from "@/shared/ui/primitives";
import { CardHeader } from "@/shared/ui/PageHeader";
import { Progress } from "@/shared/ui/Progress";
import { formatCurrency } from "@/shared/lib/format";

export function SavingsOverview({
  savings,
  income,
  rate,
  target,
}: {
  savings: number;
  income: number;
  /** Savings rate, % of income. */
  rate: number;
  /** Target savings rate, % of income. */
  target: number;
}) {
  const onTarget = rate >= target;
  const gap = Math.abs(Math.round(savings - (income * target) / 100));
  return (
    <Card>
      <CardHeader title="Savings overview" subtitle="How your savings are trending." />
      <div className="grid gap-4 border-t border-border p-4">
        <div className="flex items-center justify-between">
          <div className="flex flex-col gap-0.5">
            <strong className="text-4xl tracking-tight">{rate.toFixed(1)}%</strong>
            <span className="text-2xs text-subtle-foreground">Savings rate</span>
          </div>
          <Badge tone={onTarget ? "emerald" : "amber"} shape="pill" className="gap-1">
            {onTarget ? <TrendingUp size="0.6875rem" /> : <TrendingDown size="0.6875rem" />}
            {onTarget ? "Healthy" : "Below target"}
          </Badge>
        </div>
        <div>
          <div className="relative">
            <Progress value={rate} color={onTarget ? "emerald" : "amber"} label="Savings rate" className="h-2" />
            <i
              aria-hidden
              className="absolute -top-0.75 h-3.5 w-0.5 rounded-full bg-foreground"
              style={{ left: `${target}%` }}
            />
          </div>
          <div className="mt-1.5 flex justify-between text-3xs text-subtle-foreground">
            <span>0%</span>
            <span>Target {target}%</span>
            <span>100%</span>
          </div>
        </div>
        <div className="flex items-start gap-2.5 rounded-md bg-muted p-3">
          <WalletCards size="1.0625rem" className="mt-0.5 shrink-0 text-primary" />
          <span className="flex flex-col gap-0.75">
            <strong className="text-xs">{formatCurrency(savings)} saved this period</strong>
            <small className="text-2xs text-subtle-foreground">
              {formatCurrency(gap)} {onTarget ? "above" : "below"} your {target}% savings target.
            </small>
          </span>
        </div>
      </div>
    </Card>
  );
}
