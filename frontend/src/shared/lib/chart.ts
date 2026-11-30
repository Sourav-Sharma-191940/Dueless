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
