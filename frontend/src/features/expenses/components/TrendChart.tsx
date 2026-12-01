import { LineChart } from "lucide-react";
import { EmptyState } from "@/shared/ui/layout";
import { axisTicks, niceCeil } from "@/shared/lib/chart";
import { formatCompactCurrency, formatCurrency } from "@/shared/lib/format";
import type { SummaryPoint, TransactionSummary } from "../types";

const WIDTH = 660;
const HEIGHT = 210;
const MAX_X_LABELS = 6;

function labelFor(date: string, granularity: TransactionSummary["granularity"]) {
  const value = new Date(`${date}T12:00:00`);
  return granularity === "day"
    ? value.toLocaleDateString("en-GB", { day: "numeric", month: "short" })
    : value.toLocaleDateString("en-GB", { month: "short" });
}

/** Evenly spaced positions, always including the first and last point. */
function labelIndexes(count: number): number[] {
  if (count <= MAX_X_LABELS) return Array.from({ length: count }, (_, index) => index);
  const step = (count - 1) / (MAX_X_LABELS - 1);
  return Array.from({ length: MAX_X_LABELS }, (_, index) => Math.round(index * step));
}

/** Spending over the period (solid) against the period before it (dashed). */
export function TrendChart({
  trend,
  granularity,
}: {
  trend: SummaryPoint[];
  granularity: TransactionSummary["granularity"];
}) {
  const highest = Math.max(0, ...trend.flatMap((point) => [point.current, point.previous]));
  if (highest === 0) {
    return (
      <EmptyState
        compact
        icon={LineChart}
        title="No spending to chart"
        description="Expenses in this period and the one before it will be compared here."
        className="mt-2.5 border-t-0"
      />
    );
  }

  const max = niceCeil(highest);
  const x = (index: number) => (trend.length === 1 ? WIDTH / 2 : (index / (trend.length - 1)) * WIDTH);
  const y = (value: number) => HEIGHT - (value / max) * HEIGHT;
  const line = (pick: (point: SummaryPoint) => number) =>
    trend.map((point, index) => `${index === 0 ? "M" : "L"}${x(index).toFixed(1)} ${y(pick(point)).toFixed(1)}`).join(" ");
  const currentLine = line((point) => point.current);
  const area = `${currentLine} L${x(trend.length - 1).toFixed(1)} ${HEIGHT} L${x(0).toFixed(1)} ${HEIGHT} Z`;
  const last = trend[trend.length - 1];
  const ticks = axisTicks(max);

  return (
    <div className="mt-2.5 flex h-47.5 sm:h-55">
      <div aria-hidden className="flex w-11 flex-col justify-between pb-5.5 text-3xs text-subtle-foreground">
        {ticks.map((tick) => (
          <span key={tick}>{formatCompactCurrency(tick)}</span>
        ))}
      </div>
      <div className="relative flex-1">
        <div aria-hidden className="absolute inset-x-0 top-0 bottom-5.5 flex flex-col justify-between">
          {ticks.map((tick) => (
            <i key={tick} className="border-t border-dashed border-border" />
          ))}
        </div>
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`Spending trend. Latest ${formatCurrency(last.current)}, previous period ${formatCurrency(last.previous)}.`}
          className="absolute inset-x-0 top-0 h-[calc(100%-1.375rem)] w-full overflow-visible"
        >
          <defs>
            <linearGradient id="expenseFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--primary-accent)" stopOpacity=".18" />
              <stop offset="100%" stopColor="var(--primary-accent)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            className="fill-none stroke-border-strong stroke-[1.5] [stroke-dasharray:5_5] [vector-effect:non-scaling-stroke]"
            d={line((point) => point.previous)}
          />
          <path className="fill-[url(#expenseFill)]" d={area} />
          <path
            className="fill-none stroke-primary-accent stroke-[2.3] [vector-effect:non-scaling-stroke]"
            d={currentLine}
          />
        </svg>
        <div aria-hidden className="absolute inset-x-0 bottom-0 flex justify-between text-3xs text-subtle-foreground">
          {labelIndexes(trend.length).map((index) => (
            <span key={trend[index].date}>{labelFor(trend[index].date, granularity)}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
