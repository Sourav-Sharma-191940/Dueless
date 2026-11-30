import type { ReactNode } from "react";
import { chartColor, donutGradient } from "@/shared/lib/chart";
import { cn } from "@/shared/lib/utils";

export interface DonutItem {
  name: string;
  amount: number;
  /** Chart colour name, see shared/lib/chart. */
  color: string;
}

/**
 * Ring chart built from a conic-gradient (no chart library, no JavaScript).
 * `className` sets the size, `holeClassName` the ring thickness (inset of the
 * centre hole), and `children` render in the centre.
 */
export function DonutRing({
  items,
  label,
  className,
  holeClassName = "inset-3.75",
  children,
}: {
  items: DonutItem[];
  /** Accessible description, e.g. "Spending by category, ₹67,240 in total". */
  label: string;
  className?: string;
  holeClassName?: string;
  children?: ReactNode;
}) {
  return (
    <div
      role="img"
      aria-label={label}
      className={cn("relative grid size-27 shrink-0 place-items-center rounded-full", className)}
      // Dynamic value computed from data; cannot be a static class.
      style={{ background: donutGradient(items) }}
    >
      <span aria-hidden className={cn("absolute rounded-full bg-card", holeClassName)} />
      <div className="z-1 flex flex-col items-center text-center">{children}</div>
    </div>
  );
}

/** Small square colour key used in chart legends. */
export function ColorDot({ color, className }: { color: string; className?: string }) {
  return (
    <i
      aria-hidden
      className={cn("size-1.75 shrink-0 rounded-xs", className)}
      style={{ background: chartColor(color) }}
    />
  );
}
