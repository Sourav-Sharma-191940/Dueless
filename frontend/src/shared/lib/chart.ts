import type { Tone } from "@/shared/ui/primitives";

/**
 * Chart colours. Every chart and legend dot reads its colour from here, so the
 * palette is defined once (theme.css `--chart-*`, `--primary-accent`,
 * `--success`) and follows light/dark automatically.
 */
export type ChartColor = Tone | "blue" | "violet" | "cyan";

const chartColorVar: Record<ChartColor, string> = {
  indigo: "var(--primary-accent)",
  emerald: "var(--success)",
  amber: "var(--chart-amber)",
  rose: "var(--chart-rose)",
  slate: "var(--chart-slate)",
  blue: "var(--chart-blue)",
  violet: "var(--chart-violet)",
  cyan: "var(--chart-cyan)",
};

/** CSS colour for a named chart colour. Unknown names fall back to slate. */
export const chartColor = (name: string): string =>
  chartColorVar[name as ChartColor] ?? chartColorVar.slate;

/** `conic-gradient(...)` with one slice per item, sized by its share of the total. */
export function donutGradient(items: { amount: number; color: string }[]): string {
  const total = items.reduce((sum, item) => sum + item.amount, 0);
  if (total <= 0) return `conic-gradient(${chartColorVar.slate} 0 100%)`;
  let start = 0;
  const stops = items.map((item) => {
    const end = start + (item.amount / total) * 100;
    const stop = `${chartColor(item.color)} ${start.toFixed(2)}% ${end.toFixed(2)}%`;
    start = end;
    return stop;
  });
  return `conic-gradient(${stops.join(", ")})`;
}

/** Multipliers whose quarters are round numbers, so a 5-label axis reads cleanly (₹160k → 120, 80, 40, 0). */
const AXIS_STEPS = [1, 1.2, 1.6, 2, 2.4, 3.2, 4, 4.8, 6, 8, 10];

/** Round `value` up to an axis maximum that divides evenly into four. */
export function niceCeil(value: number): number {
  if (value <= 0) return 4;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = AXIS_STEPS.find((candidate) => value <= candidate * magnitude) ?? 10;
  return step * magnitude;
}

/** Evenly spaced axis labels from the top value down to zero. */
export function axisTicks(max: number, count = 5): number[] {
  return Array.from({ length: count }, (_, index) => (max * (count - 1 - index)) / (count - 1));
}

/** A colour name for the n-th largest slice of a chart. The long tail ("Other") is always slate. */
const RANKED_COLORS = ["indigo", "emerald", "amber", "blue", "rose", "violet", "cyan"] as const;
export const colorForRank = (rank: number): string => RANKED_COLORS[rank % RANKED_COLORS.length];
