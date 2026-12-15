import type { ReactNode } from "react";
import { CalendarClock } from "lucide-react";
import { Button, Card } from "@/shared/ui/primitives";
import { CardHeader } from "@/shared/ui/PageHeader";
import { EmptyState } from "@/shared/ui/layout";
import { cn } from "@/shared/lib/utils";
import { formatCurrency, formatDate } from "@/shared/lib/format";

export interface UpcomingItem {
  id: string;
  icon: ReactNode;
  title: string;
  subtitle: string;
  /** ISO date the payment is due. */
  date: string;
  /** "In 6 days", "3 days overdue" … */
  dueLabel: string;
  amount: number;
  /** Highlights payments that are due soon or already late. */
  urgent: boolean;
}

/** "Upcoming …" list shared by Insurance and Investments, in the style of Subscriptions' renewals. */
export function UpcomingPanel({
  title,
  subtitle,
  emptyTitle,
  items,
  onView,
}: {
  title: string;
  subtitle: string;
  emptyTitle: string;
  items: UpcomingItem[];
  onView: (id: string) => void;
}) {
  return (
    <Card className="overflow-hidden">
      <CardHeader title={title} subtitle={subtitle} />
      {items.length === 0 ? (
        <EmptyState
          compact
          icon={CalendarClock}
          title={emptyTitle}
          description="You’re all caught up for the next 30 days."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 border-t border-border p-2.5 sm:p-4 sm:pt-3.5 lg:grid-cols-2">
          {items.map((item) => (
            <article
              key={item.id}
              className={cn(
                "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 rounded-lg border border-border bg-card p-3.25 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:gap-y-0",
                item.urgent && "border-warning-border bg-warning-row",
              )}
            >
              {item.icon}
              <span className="flex min-w-0 flex-col gap-0.75">
                <strong className="truncate text-sm font-bold">{item.title}</strong>
                <small className="truncate text-3xs text-subtle-foreground">{item.subtitle}</small>
              </span>
              <span className="flex flex-col gap-0.75 max-sm:col-start-2 max-sm:row-start-2 sm:text-right">
                <strong className="text-xs">{formatDate(item.date)}</strong>
                <small className="text-3xs text-subtle-foreground">{item.dueLabel}</small>
              </span>
              <span className="flex flex-col items-end gap-0.75 max-sm:col-start-3 max-sm:row-span-2 max-sm:row-start-1">
                <strong className="text-sm">{formatCurrency(item.amount)}</strong>
                <Button variant="ghost" className="h-auto text-3xs" onClick={() => onView(item.id)}>
                  View details
                </Button>
              </span>
            </article>
          ))}
        </div>
      )}
    </Card>
  );
}
