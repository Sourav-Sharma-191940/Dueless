import { CardButton, Metric } from "@/shared/ui/layout";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import { cn } from "@/shared/lib/utils";
import { formatCurrency, formatDate } from "@/shared/lib/format";
import type { Bill } from "../types";
import { BillIcon } from "./BillIcon";

/** Grid-view card for one bill; the whole card opens the details drawer. */
export function BillGridCard({ bill, onOpen }: { bill: Bill; onOpen: () => void }) {
  return (
    <CardButton
      onClick={onOpen}
      className={cn(
        "flex flex-col gap-2 rounded-lg p-3.5 shadow-card sm:shadow-none",
        bill.status === "Overdue" && "border-destructive/30",
      )}
    >
      <span className="flex items-center justify-between">
        <BillIcon category={bill.category} />
        <StatusBadge status={bill.status} dot={false} />
      </span>
      <strong className="truncate text-md font-bold">{bill.name}</strong>
      <small className="text-2xs text-subtle-foreground">
        {bill.payee} · {bill.category}
      </small>
      <span className="mt-1 grid grid-cols-2 gap-2 border-t border-border pt-2.75">
        <Metric label="Amount" value={formatCurrency(bill.amount)} />
        <Metric label="Due date" value={formatDate(bill.dueDate)} />
      </span>
    </CardButton>
  );
}
