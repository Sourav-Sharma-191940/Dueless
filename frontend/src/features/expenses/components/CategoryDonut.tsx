import { ColorDot, DonutRing } from "@/shared/ui/DonutChart";
import { categoryBreakdown, formatCurrency } from "../data";

export function CategoryDonut() {
  const total = categoryBreakdown.reduce((sum, item) => sum + item.amount, 0);
  return (
    <div className="flex flex-col items-center gap-4.5 pt-7 pb-3.75 xs:flex-row sm:h-61.25 sm:justify-center sm:gap-6.5 sm:py-0 lg:h-68.75 lg:justify-start">
      <DonutRing
        items={categoryBreakdown}
        label={`Spending by category, ${formatCurrency(total)} in total`}
        className="xs:size-30.5 sm:size-35.5"
        holeClassName="inset-3.75 sm:inset-4.5"
      >
        <strong className="text-base tracking-tight xs:text-2xl">{formatCurrency(total)}</strong>
        <span className="mt-0.5 text-3xs text-subtle-foreground">Total spent</span>
      </DonutRing>
      <ul className="grid w-full gap-2.25 xs:w-auto xs:flex-1 sm:max-w-77.5 sm:gap-3 lg:max-w-none">
        {categoryBreakdown.map((item) => (
          <li
            key={item.name}
            className="grid grid-cols-[0.4375rem_minmax(0,1fr)_auto] items-center gap-1.75 text-2xs text-muted-foreground"
          >
            <ColorDot color={item.color} />
            <span>{item.name}</span>
            <strong className="text-2xs font-semibold text-foreground">
              {formatCurrency(item.amount)}
            </strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
