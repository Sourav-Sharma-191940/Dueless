"use client";

import { useState } from "react";
import { ArrowDownRight, ArrowUpRight, Download, TrendingUp, WalletCards } from "lucide-react";
import { Badge, Button, Card } from "@/shared/ui/primitives";
import { CardHeader, PageHeader } from "@/shared/ui/PageHeader";
import { PageStack } from "@/shared/ui/layout";
import { Select } from "@/shared/ui/Select";
import { Switch } from "@/shared/ui/form";
import { StatCard, StatGrid } from "@/shared/ui/StatCard";
import { toast } from "@/shared/ui/toast";
import { formatCurrency } from "@/shared/lib/format";
import { analyticsRanges, type AnalyticsRange } from "./data";
import { useAnalytics } from "./hooks";
import { summarize, summarizeTrend } from "./metrics";
import { ActivityTable } from "./components/ActivityTable";
import { CategoryComparison, SpendingBreakdown } from "./components/CategoryBreakdown";
import { ChangeBadge } from "./components/ChangeBadge";
import { Commitments } from "./components/Commitments";
import { ExportModal } from "./components/ExportModal";
import { FlowLegend, IncomeExpenseChart } from "./components/IncomeExpenseChart";
import { IncomeSources } from "./components/IncomeSources";
import { SavingsOverview } from "./components/SavingsOverview";
import { SpendingTrendChart } from "./components/SpendingTrendChart";

export function AnalyticsPage() {
  const [range, setRange] = useState<AnalyticsRange>("Last 6 months");
  const [compare, setCompare] = useState(true);
  const [exportOpen, setExportOpen] = useState(false);
  const { data: report, isLoading } = useAnalytics(range);

  const totals = report ? summarize(report.monthly) : null;
  const trend = report ? summarizeTrend(report.trend) : null;
  const money = (value: number | undefined) => (value === undefined ? "—" : formatCurrency(value));
  const badge = (value: number | undefined, lowerIsBetter = false) =>
    compare && value !== undefined ? <ChangeBadge value={value} lowerIsBetter={lowerIsBetter} /> : undefined;

  return (
    <PageStack>
      <PageHeader
        title="Analytics"
        subtitle="Understand your finances through spending patterns, income, savings, and financial trends."
        actions={
          <>
            <Button variant="secondary" disabled={!report} onClick={() => setExportOpen(true)}>
              <Download size="1rem" />
              Export report
            </Button>
            <Select
              value={range}
              onChange={(value) => setRange(value as AnalyticsRange)}
              label="Select analytics date range"
            >
              {analyticsRanges.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </Select>
          </>
        }
      />
      <div className="flex min-h-8.5 flex-wrap items-center gap-x-4 gap-y-2 text-sm font-medium text-subtle-foreground">
        <span>Financial overview</span>
        <Switch checked={compare} onChange={setCompare}>
          Compare with previous period
        </Switch>
        {compare && report && (
          <span className="flex items-center gap-1 text-2xs font-normal">
            <TrendingUp size="0.75rem" />
            Compared with {report.comparedWith}
          </span>
        )}
      </div>
      <StatGrid>
        <StatCard
          icon={ArrowUpRight}
          label="Total income"
          value={money(totals?.income)}
          detail="Income received in this period"
          tone="emerald"
          badge={badge(report?.changes.income)}
        />
        <StatCard
          icon={ArrowDownRight}
          label="Total expenses"
          value={money(totals?.expenses)}
          detail="Total spending in this period"
          tone="rose"
          badge={badge(report?.changes.expenses, true)}
        />
        <StatCard
          icon={WalletCards}
          label="Net savings"
          value={money(totals?.savings)}
          detail="Income minus expenses"
          tone="indigo"
          badge={badge(report?.changes.savings)}
        />
        <StatCard
          icon={TrendingUp}
          label="Savings rate"
          value={totals ? `${totals.savingsRate.toFixed(1)}%` : "—"}
          detail="Percentage of income saved"
          tone="amber"
          badge={badge(report?.changes.savingsRate)}
        />
      </StatGrid>
      <Card>
        <CardHeader
          title="Income vs expenses"
          subtitle="Compare monthly cash inflow, spending, and net savings."
          action={<FlowLegend />}
        />
        {totals && (
          <dl className="grid grid-cols-1 gap-2 border-t border-border px-3 py-3 xs:grid-cols-3 sm:px-4">
            {[
              ["Average income", totals.averageIncome],
              ["Average expenses", totals.averageExpenses],
              ["Average savings", totals.averageSavings],
            ].map(([label, value]) => (
              <div key={label} className="flex flex-col gap-0.75">
                <dt className="text-3xs text-subtle-foreground">{label}</dt>
                <dd className="text-sm font-bold">{formatCurrency(Number(value))}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="border-t border-border p-3 sm:p-4">
          <IncomeExpenseChart monthly={report?.monthly ?? null} loading={isLoading} />
        </div>
      </Card>
      {report && totals && trend && (
        <>
          <div className="grid gap-3 *:min-w-0 lg:grid-cols-2">
            <SpendingBreakdown items={report.spending} total={totals.expenses} />
            <CategoryComparison items={report.spending} enabled={compare} />
          </div>
          <Card>
            <CardHeader
              title="Monthly spending trend"
              subtitle="Your expense movement over the last 12 months."
              action={<Badge tone="indigo">12 month view</Badge>}
            />
            <dl className="grid grid-cols-1 gap-2 border-t border-border px-3 py-3 xs:grid-cols-3 sm:px-4">
              <div className="flex flex-col gap-0.75">
                <dt className="text-3xs text-subtle-foreground">Average monthly spending</dt>
                <dd className="text-sm font-bold">{formatCurrency(trend.average)}</dd>
              </div>
              <div className="flex flex-col gap-0.75">
                <dt className="text-3xs text-subtle-foreground">Highest spending month</dt>
                <dd className="text-sm font-bold">
                  {formatCurrency(trend.high.amount)} <i className="text-2xs font-normal text-subtle-foreground not-italic">{trend.high.month}</i>
                </dd>
              </div>
              <div className="flex flex-col gap-0.75">
                <dt className="text-3xs text-subtle-foreground">Lowest spending month</dt>
                <dd className="text-sm font-bold">
                  {formatCurrency(trend.low.amount)} <i className="text-2xs font-normal text-subtle-foreground not-italic">{trend.low.month}</i>
                </dd>
              </div>
            </dl>
            <div className="border-t border-border p-3 sm:p-4">
              <SpendingTrendChart trend={report.trend} average={trend.average} />
            </div>
          </Card>
          <Commitments data={report.commitments} />
          <div className="grid gap-3 *:min-w-0 lg:grid-cols-2">
            <IncomeSources items={report.incomeSources} total={totals.income} />
            <SavingsOverview
              savings={totals.savings}
              income={totals.income}
              rate={totals.savingsRate}
              target={report.savingsTarget}
            />
          </div>
        </>
      )}
      {!isLoading && <ActivityTable items={report?.activity ?? null} />}
      {exportOpen && report && (
        <ExportModal
          report={report}
          range={range}
          onClose={() => setExportOpen(false)}
          onExported={() => {
            setExportOpen(false);
            toast.success("Report downloaded");
          }}
        />
      )}
    </PageStack>
  );
}
