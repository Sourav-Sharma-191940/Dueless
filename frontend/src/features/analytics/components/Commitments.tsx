import Link from "next/link";
import { ArrowRight, CreditCard, Landmark, RefreshCw, type LucideIcon } from "lucide-react";
import { Button, Card, IconTile, type Tone } from "@/shared/ui/primitives";
import { CardHeader } from "@/shared/ui/PageHeader";
import { formatCurrency } from "@/shared/lib/format";
import type { AnalyticsReport } from "../types";

function CommitmentCard({
  icon: Icon,
  tone,
  title,
  subtitle,
  rows,
  href,
}: {
  icon: LucideIcon;
  tone: Tone;
  title: string;
  subtitle: string;
  rows: { label: string; value: string }[];
  href: string;
}) {
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-center gap-2.5">
        <IconTile tone={tone}>
          <Icon size="1.125rem" />
        </IconTile>
        <span className="flex flex-col gap-0.5">
          <strong className="text-xs">{title}</strong>
          <small className="text-2xs text-subtle-foreground">{subtitle}</small>
        </span>
      </div>
      <dl className="grid gap-2 border-t border-border pt-3 text-2xs">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between">
            <dt className="text-subtle-foreground">{row.label}</dt>
            <dd className="text-xs font-bold text-foreground">{row.value}</dd>
          </div>
        ))}
      </dl>
      <Button asChild variant="ghost" className="mt-auto self-start">
        <Link href={href}>
          View details
          <ArrowRight size="0.8125rem" />
        </Link>
      </Button>
    </Card>
  );
}

/** Loans, subscriptions and bills side by side, each linking to its page. */
export function Commitments({ data }: { data: AnalyticsReport["commitments"] }) {
  const { loans, subscriptions, bills } = data;
  return (
    <section aria-labelledby="commitments-title" className="grid gap-3">
      <div id="commitments-title">
        <CardHeader
          title="Recurring financial commitments"
          subtitle="A consolidated view of your recurring obligations."
          className="px-0 sm:px-0"
        />
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <CommitmentCard
          icon={Landmark}
          tone="indigo"
          title="Loans & EMIs"
          subtitle={`${loans.count} active loans`}
          rows={[
            { label: "Outstanding balance", value: formatCurrency(loans.outstanding) },
            { label: "Monthly EMI", value: formatCurrency(loans.monthlyEmi) },
          ]}
          href="/loans"
        />
        <CommitmentCard
          icon={RefreshCw}
          tone="emerald"
          title="Subscriptions"
          subtitle={`${subscriptions.count} active subscriptions`}
          rows={[
            { label: "Monthly recurring", value: formatCurrency(subscriptions.monthly) },
            { label: "Annual projected", value: formatCurrency(subscriptions.monthly * 12) },
          ]}
          href="/subscriptions"
        />
        <CommitmentCard
          icon={CreditCard}
          tone="amber"
          title="Bills & payments"
          subtitle={`${bills.overdue} overdue ${bills.overdue === 1 ? "bill" : "bills"}`}
          rows={[
            { label: "Upcoming bills", value: formatCurrency(bills.upcoming) },
            { label: "Paid this month", value: formatCurrency(bills.paidThisMonth) },
          ]}
          href="/bills"
        />
      </div>
    </section>
  );
}
