"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  CircleDollarSign,
  CreditCard,
  FileText,
  PiggyBank,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { Badge, Button, Card, IconTile, SectionHeader, type Tone } from "@/shared/ui/primitives";
import { CardHeader } from "@/shared/ui/PageHeader";
import { ColorDot, DonutRing } from "@/shared/ui/DonutChart";
import { EmptyState, PageStack } from "@/shared/ui/layout";
import { Select } from "@/shared/ui/Select";
import { Skeleton } from "@/shared/ui/Skeleton";
import { StatGrid } from "@/shared/ui/StatCard";
import { CellMain, DataTable, TBody, TD, TH, THead, TR } from "@/shared/ui/table";
import { LoadError } from "@/shared/ui/QueryStates";
import { colorForRank, type ChartColor } from "@/shared/lib/chart";
import { formatCompactCurrency, formatCurrency } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { useCurrentUser } from "@/shared/auth/session";
import { periods } from "./constants";
import { useOverview } from "./hooks";
import type { DashboardPeriod, PaymentKind, PaymentStatus } from "./types";
import { SpendingChart } from "./components/SpendingChart";
import { SummaryCard } from "./components/SummaryCard";

const kindIcon: Record<PaymentKind, LucideIcon> = {
  "Loan EMI": CircleDollarSign,
  Bill: CreditCard,
  Subscription: RefreshCw,
  Insurance: ShieldCheck,
  Investment: PiggyBank,
};
const statusTone: Record<PaymentStatus, Tone> = {
  Overdue: "rose",
  "Due soon": "amber",
  Upcoming: "indigo",
};

/** "12 Jun" */
const shortDate = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short" });

const greeting = (hour: number) => (hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening");

/** "8.2% less than last month", or a plain note when there is nothing to compare with. */
function changeText(change: number | null, noun: string) {
  if (change === null) return `No ${noun} to compare with yet`;
  if (change === 0) return `Same as ${noun}`;
  return `${Math.abs(change)}% ${change > 0 ? "more" : "less"} than ${noun}`;
}

export function DashboardPage() {
  const user = useCurrentUser();
  const [period, setPeriod] = useState<DashboardPeriod>("last_6_months");
  const { data, isPending, isError, refetch } = useOverview(period);
  // Rendered only after sign-in (on the client), so the real current time is safe to read.
  const [now] = useState(() => new Date());

  const header = (
    <div className="flex items-end justify-between">
      <div>
        <div className="mb-1.75 flex items-center gap-1.75 text-2xs font-semibold tracking-wider text-muted-foreground uppercase sm:text-xs">
          <span aria-hidden className="size-1.5 rounded-full bg-success ring-3 ring-success-soft" />{" "}
          {now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}
        </div>
        <h1>
          {greeting(now.getHours())}, {user.name.split(" ")[0]}
        </h1>
        <p className="mt-0.5 text-md text-muted-foreground sm:mt-1 sm:text-base">
          Here&apos;s your personal financial overview.
        </p>
      </div>
    </div>
  );

  if (isError) {
    return (
      <PageStack>
        {header}
        <Card>
          <LoadError what="your overview" onRetry={() => void refetch()} />
        </Card>
      </PageStack>
    );
  }

  if (isPending) {
    return (
      <PageStack>
        {header}
        <div role="status" aria-label="Loading your overview" className="grid gap-3">
          <StatGrid>
            {[0, 1, 2, 3].map((item) => (
              <Skeleton key={item} className="h-32 rounded-lg" />
            ))}
          </StatGrid>
          <Skeleton className="h-72 rounded-lg" />
          <Skeleton className="h-60 rounded-lg" />
        </div>
      </PageStack>
    );
  }

  const { expenses, upcoming, loans, subscriptions, spending, categories, recentActivity, documentAlerts } = data;
  const categoryItems = categories.items.map((item, index) => ({
    ...item,
    color: (item.name === "Other" ? "slate" : colorForRank(index)) as ChartColor,
  }));
  const spendingChange = spending.change;

  return (
    <PageStack>
      {header}

      <StatGrid>
        <SummaryCard
          icon={ReceiptText}
          label="Monthly expenses"
          value={formatCurrency(expenses.thisMonth)}
          detail={changeText(expenses.change, "last month")}
          trend={expenses.change === null || expenses.change === 0 ? "neutral" : expenses.change > 0 ? "up" : "down"}
          tone="indigo"
        />
        <SummaryCard
          icon={CalendarDays}
          label="Upcoming payments"
          value={formatCurrency(upcoming.total)}
          detail={`${upcoming.count} ${upcoming.count === 1 ? "payment" : "payments"} in ${upcoming.windowDays} days`}
          trend="neutral"
          tone="amber"
        />
        <SummaryCard
          icon={CircleDollarSign}
          label="Outstanding loans"
          value={formatCurrency(loans.outstanding)}
          detail={`${formatCurrency(loans.paidThisMonth)} paid this month`}
          trend="neutral"
          tone="rose"
        />
        <SummaryCard
          icon={RefreshCw}
          label="Subscriptions"
          value={`${formatCurrency(Math.round(subscriptions.monthly))}/mo`}
          detail={`${subscriptions.renewalsThisWeek} ${subscriptions.renewalsThisWeek === 1 ? "renewal" : "renewals"} this week`}
          trend="neutral"
          tone="emerald"
        />
      </StatGrid>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5 *:min-w-0 sm:gap-3.5 lg:grid-cols-[minmax(0,1.22fr)_minmax(25rem,0.78fr)]">
        <Card className="p-3.75 sm:p-4.75">
          <SectionHeader
            title="Expense analytics"
            subtitle="Your spending trend over time"
            action={
              <Select
                value={period}
                onChange={(value) => setPeriod(value as DashboardPeriod)}
                label="Select analytics period"
              >
                {periods.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
            }
          />
          <div className="mt-2 flex items-center gap-2.25 sm:mt-2.75">
            <strong className="text-3xl tracking-tight">{formatCurrency(spending.total)}</strong>
            <span className="hidden text-xs text-subtle-foreground sm:inline">Total spent</span>
            {spendingChange !== null && (
              <Badge tone={spendingChange > 0 ? "amber" : "emerald"}>
                {spendingChange > 0 ? <TrendingUp size="0.75rem" /> : <TrendingDown size="0.75rem" />}{" "}
                {Math.abs(spendingChange)}%
              </Badge>
            )}
          </div>
          <SpendingChart series={spending.series} />
        </Card>

        <Card className="p-3.75 sm:p-4.75">
          <SectionHeader title="Upcoming payments" subtitle={`Next ${upcoming.windowDays} days`} />
          {upcoming.items.length === 0 ? (
            <EmptyState
              compact
              icon={CalendarDays}
              title="Nothing due soon"
              description="Bills, EMIs and renewals due in the next 30 days appear here."
              className="border-t-0"
            />
          ) : (
            <div className="mt-1 sm:mt-1.75">
              {upcoming.items.map((item) => {
                const Icon = kindIcon[item.kind];
                const tone = statusTone[item.status];
                return (
                  <div
                    key={`${item.kind}-${item.id}`}
                    className="grid min-h-14.5 grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-2 border-b border-border sm:grid-cols-[2.25rem_minmax(6.875rem,1fr)_4.1875rem_4.5rem] sm:gap-2.5"
                  >
                    <IconTile tone={tone} className="size-8">
                      <Icon size="1.125rem" />
                    </IconTile>
                    <span className="flex min-w-0 flex-col gap-0.75">
                      <strong className="truncate text-xs font-semibold">{item.title}</strong>
                      <small className="truncate text-2xs text-subtle-foreground">{item.meta}</small>
                    </span>
                    <span className="flex min-w-15.5 flex-col items-end gap-0.75 tabular-nums sm:min-w-0">
                      <strong className="truncate text-xs font-semibold">{formatCurrency(item.amount)}</strong>
                      <small className="text-2xs text-subtle-foreground">{shortDate(item.dueDate)}</small>
                    </span>
                    <Badge tone={tone} className="max-sm:hidden">
                      {item.status}
                    </Badge>
                  </div>
                );
              })}
            </div>
          )}
          <div className="flex justify-between pt-3.5 text-xs text-muted-foreground">
            <span>
              Total upcoming
              {upcoming.count > upcoming.items.length && ` (${upcoming.count} payments)`}
            </span>
            <strong className="text-md text-foreground">{formatCurrency(upcoming.total)}</strong>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-2.5 *:min-w-0 sm:gap-3.5 lg:grid-cols-[minmax(0,1.52fr)_minmax(22.5rem,0.72fr)]">
        <Card className="overflow-hidden">
          <CardHeader
            title="Recent activity"
            subtitle="Your latest transactions"
            action={
              <Button asChild variant="ghost">
                <Link href="/expenses">
                  View all
                  <ArrowRight size="0.8125rem" />
                </Link>
              </Button>
            }
          />
          {recentActivity.length === 0 ? (
            <EmptyState
              compact
              icon={ReceiptText}
              title="No transactions yet"
              description="Add an expense or income on the Expenses page to see it here."
            />
          ) : (
            <DataTable>
              <THead>
                <TH>Description</TH>
                <TH>Category</TH>
                <TH>Date</TH>
                <TH align="right">Amount</TH>
              </THead>
              <TBody>
                {recentActivity.map((item) => {
                  const income = item.type === "Income";
                  return (
                    <TR key={item.id}>
                      <TD primary>
                        <CellMain
                          icon={
                            <IconTile tone={income ? "emerald" : "indigo"} className="size-7 rounded-sm">
                              <ReceiptText size="1rem" />
                            </IconTile>
                          }
                          title={item.description}
                          subtitle={item.source}
                        />
                      </TD>
                      <TD label="Category">
                        <Badge>{item.category}</Badge>
                      </TD>
                      <TD label="Date">{shortDate(item.date)}</TD>
                      <TD
                        label="Amount"
                        align="right"
                        className={cn(
                          "font-semibold tabular-nums max-sm:text-right",
                          income ? "text-success" : "text-foreground",
                        )}
                      >
                        {income ? "+" : "−"} {formatCurrency(item.amount)}
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </DataTable>
          )}
        </Card>

        <div className="grid gap-2.5 *:min-w-0 sm:grid-cols-2 sm:gap-3.5 lg:grid-cols-1">
          <Card className="p-3.75 sm:p-4.75">
            <SectionHeader title="Spending by category" subtitle="This month" />
            {categoryItems.length === 0 ? (
              <p className="mt-3 text-xs text-muted-foreground">No expenses recorded this month.</p>
            ) : (
              <div className="mt-3 mb-1 flex items-center justify-center gap-5 sm:mt-3.5 sm:mb-0 sm:justify-start sm:gap-6">
                <DonutRing
                  items={categoryItems}
                  label={`Spending by category, ${formatCurrency(categories.total)} in total`}
                  className="size-26 sm:size-28"
                  holeClassName="inset-3.25"
                >
                  <strong className="text-lg">{formatCompactCurrency(categories.total)}</strong>
                  <span className="text-3xs text-subtle-foreground">Total</span>
                </DonutRing>
                <ul className="grid max-w-45 flex-1 gap-2.5 sm:max-w-none">
                  {categoryItems.map((item) => (
                    <li
                      key={item.name}
                      className="grid grid-cols-[0.4375rem_1fr_auto] items-center gap-1.5 text-2xs text-muted-foreground"
                    >
                      <ColorDot color={item.color} />
                      <span className="truncate">{item.name}</span>
                      <strong className="text-2xs font-semibold text-foreground">
                        {formatCurrency(item.amount)}
                      </strong>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>

          <Card className="p-3.75 pb-0.75 sm:p-4.75 sm:pb-1.25">
            <SectionHeader
              title="Document alerts"
              action={
                documentAlerts.length > 0 ? (
                  <Badge tone="amber">{documentAlerts.length} to review</Badge>
                ) : undefined
              }
            />
            {documentAlerts.length === 0 ? (
              <p className="my-3 text-xs text-muted-foreground">
                No documents are expired or close to expiring.
              </p>
            ) : (
              <div className="mt-2">
                {documentAlerts.map((alert) => {
                  const tone: Tone = alert.status === "Expired" ? "rose" : "amber";
                  return (
                    <div
                      key={alert.id}
                      className="grid min-h-14.5 grid-cols-[2.125rem_1fr_auto] items-center gap-2.5 border-t border-border"
                    >
                      <IconTile tone={tone} className="size-8">
                        <FileText size="1.125rem" />
                      </IconTile>
                      <span className="flex min-w-0 flex-col gap-0.75">
                        <strong className="truncate text-xs">{alert.title}</strong>
                        <small className="text-2xs text-subtle-foreground">
                          {alert.status === "Expired" ? "Expired" : "Expires"} {shortDate(alert.expiresOn)}
                        </small>
                      </span>
                      <Badge tone={tone}>
                        {alert.days < 0 ? "Expired" : alert.days === 0 ? "Today" : `${alert.days} days`}
                      </Badge>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      </div>
    </PageStack>
  );
}
