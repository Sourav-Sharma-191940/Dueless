import { cn } from "@/shared/lib/utils";
import { formatCurrency } from "@/shared/lib/format";

/** "+₹1,200 (+12%)" or "−₹300", for places that need plain text. */
export function gainLabel(gain: number, percent: number | null): string {
  const sign = gain > 0 ? "+" : gain < 0 ? "−" : "";
  return `${sign}${formatCurrency(Math.abs(gain))}${percent !== null ? ` (${sign}${Math.abs(percent)}%)` : ""}`;
}

/** A gain in green, a loss in red, with the percentage when it can be worked out. */
export function GainText({ gain, percent, className }: { gain: number; percent: number | null; className?: string }) {
  const sign = gain > 0 ? "+" : gain < 0 ? "−" : "";
  return (
    <span className={cn(gain > 0 && "text-success", gain < 0 && "text-destructive", className)}>
      {sign}
      {formatCurrency(Math.abs(gain))}
      {percent !== null && ` (${sign}${Math.abs(percent)}%)`}
    </span>
  );
}
