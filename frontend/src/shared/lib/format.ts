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

/** A Date as "YYYY-MM-DD" in the user's own time zone (toISOString would shift it to UTC). */
export function toISODate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export const todayISO = () => toISODate(new Date());

/** `iso` moved by whole days (negative = earlier). */
export function addDaysISO(iso: string, days: number): string {
  const date = new Date(`${iso}T12:00:00`);
  date.setDate(date.getDate() + days);
  return toISODate(date);
}

/** How much `current` differs from `previous`, in percent (one decimal). `null` when there is nothing to compare against. */
export function percentChange(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}
