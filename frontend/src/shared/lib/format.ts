/** Indian-rupee amount with lakh/crore grouping, e.g. ₹1,42,000. */
export const formatCurrency = (value: number) => `₹${value.toLocaleString("en-IN")}`;

/** Compact rupee amount for chart axes, e.g. 120000 → ₹120k. */
export const formatCompactCurrency = (value: number) =>
  value >= 1000 ? `₹${Math.round(value / 1000)}k` : `₹${value}`;

/** "2026-10-12" → "12 Oct 2026". Dates are noon-anchored so time zones can't shift the day. */
export function formatDate(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/** Whole days from `from` to `to` (both "YYYY-MM-DD"); negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  const ms = new Date(`${to}T12:00:00`).getTime() - new Date(`${from}T12:00:00`).getTime();
  return Math.round(ms / 86_400_000);
}

/** Human wording for a day offset: "3 days overdue", "Due today", "In 5 days". */
export function describeDays(days: number): string {
  if (days < 0) return `${Math.abs(days)} ${Math.abs(days) === 1 ? "day" : "days"} overdue`;
  if (days === 0) return "Due today";
  return `In ${days} ${days === 1 ? "day" : "days"}`;
}
