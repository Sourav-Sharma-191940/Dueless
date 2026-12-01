"use client";

import { ArrowDownRight, ArrowUpRight, Copy, Pencil, Trash2 } from "lucide-react";
import { Badge, Button, IconTile } from "@/shared/ui/primitives";
import { DetailsDrawer } from "@/shared/ui/DetailsDrawer";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import { cn } from "@/shared/lib/utils";
import { formatCurrency, formatDate } from "@/shared/lib/format";
import type { Transaction } from "../types";

export function TransactionDrawer({
  transaction,
  onClose,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  transaction: Transaction;
  onClose: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const isIncome = transaction.type === "Income";
  return (
    <DetailsDrawer
      label={`${transaction.description} details`}
      icon={
        <IconTile tone={isIncome ? "emerald" : "indigo"} size="lg">
          {isIncome ? <ArrowUpRight size="1.375rem" /> : <ArrowDownRight size="1.375rem" />}
        </IconTile>
      }
      title={transaction.description}
      badges={
        <>
          <Badge tone="slate">{transaction.category}</Badge>
          <StatusBadge status={transaction.type} tone={isIncome ? "emerald" : "indigo"} dot={false} />
        </>
      }
      detailsTitle="Transaction information"
      details={[
        { label: "Merchant", value: transaction.merchant || "Not added" },
        { label: "Date", value: formatDate(transaction.date) },
        { label: "Payment method", value: transaction.paymentMethod || "Not added" },
        { label: "Category", value: transaction.category },
      ]}
      notes={transaction.notes || "No notes were added to this transaction."}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onEdit}>
            <Pencil size="0.9375rem" />
            Edit transaction
          </Button>
          <Button variant="secondary" onClick={onDuplicate}>
            <Copy size="0.9375rem" />
            Duplicate
          </Button>
          <Button variant="danger-ghost" onClick={onDelete}>
            <Trash2 size="0.9375rem" />
            Delete
          </Button>
        </>
      }
    >
      <div
        className={cn(
          "mt-5.5 rounded-md p-4 text-4xl font-bold tracking-tight",
          isIncome ? "bg-success-soft text-success" : "bg-muted text-foreground",
        )}
      >
        {isIncome ? "+" : "−"} {formatCurrency(transaction.amount)}
      </div>
    </DetailsDrawer>
  );
}
