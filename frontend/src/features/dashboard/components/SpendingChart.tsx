import { axisTicks, niceCeil } from "@/shared/lib/chart";
import { formatCompactCurrency, formatCurrency } from "@/shared/lib/format";

const WIDTH = 680;
const HEIGHT = 220;

/** Area chart of spending per month. The last point is marked and labelled. */
export function SpendingChart({ series }: { series: { month: string; amount: number }[] }) {
  const max = niceCeil(Math.max(0, ...series.map((point) => point.amount)));
  const x = (index: number) => (series.length === 1 ? WIDTH : (index / (series.length - 1)) * WIDTH);
  const y = (amount: number) => HEIGHT - (amount / max) * HEIGHT;
  const line = series
    .map((point, index) => `${index === 0 ? "M" : "L"}${x(index).toFixed(1)} ${y(point.amount).toFixed(1)}`)
    .join(" ");
  const last = series[series.length - 1];

  return (
    <div
      className="mt-2.5 flex h-47.5 sm:mt-3.75 sm:h-57"
      role="img"
      aria-label={`Monthly spending from ${series[0].month} to ${last.month}; latest ${formatCurrency(last.amount)}`}
    >
      <div aria-hidden className="flex w-10.5 flex-col justify-between pb-6 text-2xs text-subtle-foreground">
        {axisTicks(max).map((tick) => (
          <span key={tick}>{formatCompactCurrency(tick)}</span>
        ))}
      </div>
      <div className="relative flex-1">
        <div aria-hidden className="absolute inset-x-0 top-0 bottom-6 flex flex-col justify-between">
          {axisTicks(max).map((tick) => (
            <i key={tick} className="border-t border-dashed border-border" />
          ))}
        </div>
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          aria-hidden
          className="absolute inset-x-0 top-0 h-[calc(100%-1.5rem)] w-full overflow-visible"
        >
          <defs>
            <linearGradient id="dashboardChartFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--primary-accent)" stopOpacity="0.18" />
              <stop offset="100%" stopColor="var(--primary-accent)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path className="fill-[url(#dashboardChartFill)]" d={`${line} L${WIDTH} ${HEIGHT} L0 ${HEIGHT} Z`} />
          <path
            className="fill-none stroke-primary-accent stroke-[2.5] [vector-effect:non-scaling-stroke]"
            d={line}
          />
        </svg>
        <div className="absolute inset-x-0 top-0 h-[calc(100%-1.5rem)]">
          <i
            aria-hidden
            className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary-accent bg-card"
            style={{ left: "100%", top: `${(y(last.amount) / HEIGHT) * 100}%` }}
          />
        </div>
        <div aria-hidden className="absolute inset-x-0 bottom-0 flex justify-between text-2xs text-subtle-foreground">
          {series.map((point) => (
            <span key={point.month}>{point.month}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
