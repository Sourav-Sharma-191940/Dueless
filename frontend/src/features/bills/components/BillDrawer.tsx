"use client";

import { CalendarClock, Check, Pencil, Trash2 } from "lucide-react";
import { Badge, Button } from "@/shared/ui/primitives";
import { DetailsDrawer } from "@/shared/ui/DetailsDrawer";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import { cn } from "@/shared/lib/utils";
import { describeDays, formatCurrency, formatDate } from "@/shared/lib/format";
import type { Bill } from "../types";
import { BillIcon } from "./BillIcon";

export function BillDrawer({
  bill,
  onClose,
  onPaid,
  onEdit,
  onDelete,
}: {
  bill: Bill;
  onClose: () => void;
  onPaid: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const overdue = bill.status === "Overdue";
  return (
    <DetailsDrawer
      label={`${bill.name} details`}
      icon={<BillIcon category={bill.category} large />}
      title={bill.name}
      subtitle={bill.payee}
      badges={
        <>
          <Badge>{bill.category}</Badge>
          <StatusBadge status={bill.status} />
        </>
      }
      detailsTitle="Payment information"
      details={[
        { label: "Billing frequency", value: bill.frequency },
        { label: "Payment method", value: bill.paymentMethod || "Not specified" },
        { label: "Payment account", value: bill.paymentAccount || "Not specified" },
        { label: "Last paid", value: bill.lastPaidOn ? formatDate(bill.lastPaidOn) : "Not paid yet" },
        { label: "Reminder", value: bill.reminderEnabled ? "Enabled" : "Off" },
      ]}
      notes={bill.notes || "No notes added."}
      stackedActions
      actions={
        <>
          {bill.status !== "Paid" && (
            <Button onClick={onPaid}>
              <Check size="0.9375rem" />
              Mark as paid
            </Button>
          )}
          <Button variant="secondary" onClick={onEdit}>
            <Pencil size="0.9375rem" />
            Edit bill
          </Button>
          <Button variant="danger-ghost" onClick={onDelete}>
            <Trash2 size="0.9375rem" />
            Delete bill
          </Button>
        </>
      }
      onClose={onClose}
    >
      <div
        className={cn(
          "mt-4 rounded-md border border-border bg-muted p-3.5",
          overdue && "border-destructive/30 bg-destructive-soft",
        )}
      >
        <span className="text-2xs text-subtle-foreground">Amount due</span>
        <strong className="mt-1 block text-3xl tracking-tight">{formatCurrency(bill.amount)}</strong>
        <div className="mt-2 flex items-center gap-1.5 text-2xs text-muted-foreground">
          <CalendarClock size="0.9375rem" />
          <span>
            {bill.status === "Paid" ? "Was due" : "Due"} {formatDate(bill.dueDate)}{bill.status !== "Paid" && (<> · <b className={cn(overdue && "text-destructive")}>{describeDays(bill.daysUntilDue)}</b></>)}
          </span>
        </div>
      </div>
    </DetailsDrawer>
  );
}
