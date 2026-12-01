import { formatCompactCurrency, formatCurrency } from "@/shared/lib/format";
import { axisTicks, niceCeil } from "@/shared/lib/chart";

const WIDTH = 760;
const HEIGHT = 210;

/** Line + area chart of monthly spending with an average marker. */
export function SpendingTrendChart({
  trend,
  average,
}: {
  trend: { month: string; amount: number }[];
  average: number;
}) {
  const max = niceCeil(Math.max(...trend.map((item) => item.amount)));
  const x = (index: number) => (trend.length === 1 ? WIDTH : (index / (trend.length - 1)) * WIDTH);
  const y = (amount: number) => HEIGHT - (amount / max) * HEIGHT;
  const line = trend.map((item, index) => `${index === 0 ? "M" : "L"}${x(index).toFixed(1)} ${y(item.amount).toFixed(1)}`).join(" ");
  const area = `${line} L${WIDTH} ${HEIGHT} L0 ${HEIGHT} Z`;
  const last = trend[trend.length - 1];

  return (
    <div className="flex h-50 sm:h-60">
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
        <div className="absolute inset-x-0 top-0 bottom-5.5">
          <svg
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            preserveAspectRatio="none"
            role="img"
            aria-label={`Monthly spending from ${trend[0].month} to ${last.month}; latest ${formatCurrency(last.amount)}, average ${formatCurrency(average)}`}
            className="size-full overflow-visible"
          >
            <defs>
              <linearGradient id="analyticsTrendFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--primary-accent)" stopOpacity=".18" />
                <stop offset="100%" stopColor="var(--primary-accent)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path className="fill-[url(#analyticsTrendFill)]" d={area} />
            <path
              className="fill-none stroke-primary-accent stroke-[2.3] [vector-effect:non-scaling-stroke]"
              d={line}
            />
          </svg>
          <i
            aria-hidden
            className="absolute inset-x-0 border-t border-dashed border-border-strong"
            style={{ top: `${(y(average) / HEIGHT) * 100}%` }}
          />
          <span
            className="absolute right-0 -translate-y-full rounded-xs bg-card px-1 text-3xs text-subtle-foreground"
            style={{ top: `${(y(average) / HEIGHT) * 100}%` }}
          >
            Average {formatCurrency(average)}
          </span>
          <i
            aria-hidden
            className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary-accent bg-card"
            style={{ left: "100%", top: `${(y(last.amount) / HEIGHT) * 100}%` }}
          />
        </div>
        <div aria-hidden className="absolute inset-x-0 bottom-0 flex justify-between text-3xs text-subtle-foreground">
          {trend.map((item) => (
            <span key={item.month}>{item.month}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
