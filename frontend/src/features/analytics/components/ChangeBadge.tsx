import { TrendingDown, TrendingUp } from "lucide-react";
import { Badge } from "@/shared/ui/primitives";

/**
 * Percentage change versus the previous period. `lowerIsBetter` flips the
 * colour for costs: a rise in spending is shown as a warning, not a gain.
 */
export function ChangeBadge({ value, lowerIsBetter = false }: { value: number; lowerIsBetter?: boolean }) {
  const up = value >= 0;
  const good = up !== lowerIsBetter;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <Badge tone={good ? "emerald" : "rose"} shape="pill" className="gap-0.75">
      <Icon size="0.6875rem" aria-hidden />
      <span className="sr-only">{up ? "Up" : "Down"} </span>
      {up ? "+" : "−"}
      {Math.abs(value)}%
    </Badge>
  );
}
