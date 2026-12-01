import type { AnalyticsReport, CategoryAmount, MonthlyFlow } from "./types";

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const average = (values: number[]) => (values.length ? sum(values) / values.length : 0);

/** Headline numbers derived from the monthly series, so they always agree with the chart. */
export function summarize(monthly: MonthlyFlow[]) {
  const income = sum(monthly.map((item) => item.income));
  const expenses = sum(monthly.map((item) => item.expenses));
  const savings = income - expenses;
  return {
    income,
    expenses,
    savings,
    savingsRate: income > 0 ? (savings / income) * 100 : 0,
    averageIncome: Math.round(average(monthly.map((item) => item.income))),
    averageExpenses: Math.round(average(monthly.map((item) => item.expenses))),
    averageSavings: Math.round(average(monthly.map((item) => item.income - item.expenses))),
  };
}

/** Each item's share of the list total, as a percentage with one decimal. */
export function withShare<T extends CategoryAmount>(items: T[]): (T & { percent: number })[] {
  const total = sum(items.map((item) => item.amount));
  return items.map((item) => ({
    ...item,
    percent: total > 0 ? Math.round((item.amount / total) * 1000) / 10 : 0,
  }));
}

export function summarizeTrend(trend: AnalyticsReport["trend"]) {
  const amounts = trend.map((item) => item.amount);
  const high = trend.reduce((best, item) => (item.amount > best.amount ? item : best), trend[0]);
  const low = trend.reduce((best, item) => (item.amount < best.amount ? item : best), trend[0]);
  return { average: Math.round(average(amounts)), high, low };
}
