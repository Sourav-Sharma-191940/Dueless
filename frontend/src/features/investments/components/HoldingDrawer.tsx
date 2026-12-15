"use client";

import { Archive, ArchiveRestore, CalendarClock, Check, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Badge, Button } from "@/shared/ui/primitives";
import { DetailsDrawer, SectionLabel } from "@/shared/ui/DetailsDrawer";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import { cn } from "@/shared/lib/utils";
import { describeDays, formatCurrency, formatDate } from "@/shared/lib/format";
import { moneyBack, transactionLabel } from "../constants";
import { useTransactions } from "../hooks";
import type { Holding } from "../types";
import { GainText } from "./GainText";
import { HoldingIcon } from "./HoldingIcon";

export function HoldingDrawer({
  holding,
  onClose,
  onAddMoney,
  onUpdateValue,
  onContribute,
  onToggleClosed,
  onEdit,
  onDelete,
}: {
  holding: Holding;
  onClose: () => void;
  onAddMoney: () => void;
  onUpdateValue: () => void;
  onContribute: () => void;
  onToggleClosed: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { data: lines = [], isPending } = useTransactions(holding.id);
  const closed = holding.closedOn !== null;
  const late = holding.status === "Overdue";
  return (
    <DetailsDrawer
      label={`${holding.name} details`}
      icon={<HoldingIcon kind={holding.kind} large />}
      title={holding.name}
      subtitle={holding.institution || holding.kind}
      badges={
        <>
          <Badge>{holding.kind}</Badge>
          <StatusBadge status={holding.status} />
        </>
      }
      detailsTitle="Investment information"
      details={[
        { label: "Invested", value: formatCurrency(holding.invested) },
        { label: "Taken out", value: formatCurrency(holding.withdrawn) },
        { label: "Earned (dividend, interest)", value: formatCurrency(holding.income) },
        { label: "Owner", value: holding.owner || "Not specified" },
        { label: "Folio / account", value: holding.reference || "Not added" },
        { label: "Interest rate", value: holding.interestRate !== null ? `${holding.interestRate}% a year` : "Not added" },
        { label: "Started", value: holding.startDate ? formatDate(holding.startDate) : "Not added" },
        { label: "Matures", value: holding.maturityDate ? formatDate(holding.maturityDate) : "No maturity date" },
        {
          label: "Instalment",
          value: holding.contribution !== null ? `${formatCurrency(holding.contribution)} · ${holding.contributionFrequency}` : "None",
        },
        { label: "Reminder", value: holding.reminderEnabled ? "Enabled" : "Off" },
      ]}
      notes={holding.notes || "No notes added."}
      stackedActions
      actions={
        <>
          {!closed && (
            <Button onClick={onAddMoney}>
              <Plus size="0.9375rem" />
              Add money movement
            </Button>
          )}
          {!closed && holding.nextContributionDate && (
            <Button variant="secondary" onClick={onContribute}>
              <Check size="0.9375rem" />
              Record instalment
            </Button>
          )}
          {!closed && (
            <Button variant="secondary" onClick={onUpdateValue}>
              <RefreshCw size="0.9375rem" />
              Update current value
            </Button>
          )}
          <Button variant="secondary" onClick={onEdit}>
            <Pencil size="0.9375rem" />
            Edit details
          </Button>
          <Button variant="secondary" onClick={onToggleClosed}>
            {closed ? <ArchiveRestore size="0.9375rem" /> : <Archive size="0.9375rem" />}
            {closed ? "Reopen" : "Mark as closed"}
          </Button>
          <Button variant="danger-ghost" onClick={onDelete}>
            <Trash2 size="0.9375rem" />
            Delete investment
          </Button>
        </>
      }
      footer={
        <>
          <SectionLabel>Money movements</SectionLabel>
          {isPending ? (
            <p className="text-2xs text-muted-foreground">Loading...</p>
          ) : lines.length === 0 ? (
            <p className="text-2xs text-muted-foreground">Nothing recorded yet. Add what you have put in so far.</p>
          ) : (
            <ul className="grid gap-1.5">
              {lines.map((line) => (
                <li key={line.id} className="flex items-center justify-between gap-3 rounded-sm border border-border px-3 py-2 text-2xs">
                  <span className="flex min-w-0 flex-col">
                    <strong className="text-foreground">{transactionLabel(line.kind)}</strong>
                    <small className="truncate text-subtle-foreground">
                      {formatDate(line.date)}
                      {line.note && ` · ${line.note}`}
                    </small>
                  </span>
                  <strong className={cn(moneyBack.includes(line.kind) ? "text-success" : "text-foreground")}>
                    {moneyBack.includes(line.kind) ? "+" : ""}
                    {formatCurrency(line.amount)}
                  </strong>
                </li>
              ))}
            </ul>
          )}
        </>
      }
      onClose={onClose}
    >
      <div className={cn("mt-4 rounded-md border border-border bg-muted p-3.5", late && "border-destructive/30 bg-destructive-soft")}>
        <span className="text-2xs text-subtle-foreground">
          {holding.currentValue !== null && holding.valueAsOf ? `Worth ${formatDate(holding.valueAsOf)}` : "At cost (no value entered)"}
        </span>
        <strong className="mt-1 block text-3xl tracking-tight">{formatCurrency(holding.value)}</strong>
        {holding.invested > 0 && (
          <div className="mt-1 text-2xs font-semibold">
            <GainText gain={holding.gain} percent={holding.gainPercent} />
            <span className="font-normal text-muted-foreground"> overall</span>
          </div>
        )}
        {holding.nextContributionDate && holding.daysUntilContribution !== null && !closed && (
          <div className="mt-2 flex items-center gap-1.5 text-2xs text-muted-foreground">
            <CalendarClock size="0.9375rem" />
            <span>
              Next instalment {formatDate(holding.nextContributionDate)} · <b className={cn(late && "text-destructive")}>{describeDays(holding.daysUntilContribution)}</b>
            </span>
          </div>
        )}
      </div>
    </DetailsDrawer>
  );
}
