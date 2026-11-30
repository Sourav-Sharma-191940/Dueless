import { Card } from "@/shared/ui/primitives";
import { CardHeader } from "@/shared/ui/PageHeader";
import { CardButton, EmptyState } from "@/shared/ui/layout";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import { cn } from "@/shared/lib/utils";
import { formatCurrency, formatDate } from "@/shared/lib/format";
import { CalendarCheck } from "lucide-react";
import { billDays, type Bill } from "../data";
import { BillIcon } from "./BillIcon";

function daysLabel(days: number) {
  if (days < 0) return `${Math.abs(days)} ${Math.abs(days) === 1 ? "day" : "days"} overdue`;
  if (days === 0) return "Due today";
  return `${days} ${days === 1 ? "day" : "days"} left`;
}

/** Next unpaid bills, soonest first. */
export function UpcomingPayments({ bills, onOpen }: { bills: Bill[]; onOpen: (bill: Bill) => void }) {
  return (
    <Card>
      <CardHeader title="Upcoming payments" subtitle="Payments due in the next 30 days." />
      {bills.length === 0 ? (
        <EmptyState
          compact
          icon={CalendarCheck}
          title="Nothing due soon"
          description="Unpaid bills due in the next 30 days will appear here."
        />
      ) : (
        <div className="grid gap-2 border-t border-border p-2.5 sm:grid-cols-2 sm:p-4 xl:grid-cols-4">
          {bills.map((bill) => (
            <CardButton
              key={bill.id}
              surface="muted"
              onClick={() => onOpen(bill)}
              className={cn(
                "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2.5 gap-y-2 p-3",
                bill.status === "Overdue" && "border-destructive/30",
              )}
            >
              <BillIcon category={bill.category} />
              <span className="flex min-w-0 flex-col gap-0.75">
                <strong className="truncate text-xs text-foreground">{bill.name}</strong>
                <small className="truncate text-2xs text-subtle-foreground">{bill.payee}</small>
              </span>
              <span className="col-span-full flex items-end justify-between gap-2 border-t border-border pt-2">
                <span className="flex flex-col gap-0.75">
                  <strong className="text-xs text-foreground">{formatDate(bill.dueISO)}</strong>
                  <small className="text-3xs text-subtle-foreground">{daysLabel(billDays(bill))}</small>
                </span>
                <span className="flex flex-col items-end gap-1">
                  <strong className="text-xs text-foreground">{formatCurrency(bill.amount)}</strong>
                  <StatusBadge status={bill.status} dot={false} />
                </span>
              </span>
            </CardButton>
          ))}
        </div>
      )}
    </Card>
  );
}
