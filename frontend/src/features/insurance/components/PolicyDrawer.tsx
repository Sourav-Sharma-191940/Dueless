"use client";

import type { ReactNode } from "react";
import { CalendarClock, Check, Pencil, Trash2 } from "lucide-react";
import { Badge, Button } from "@/shared/ui/primitives";
import { DetailsDrawer } from "@/shared/ui/DetailsDrawer";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import { cn } from "@/shared/lib/utils";
import { describeDays, formatCurrency, formatDate } from "@/shared/lib/format";
import { frequencyLabels } from "../constants";
import type { Policy } from "../types";
import { PolicyIcon } from "./PolicyIcon";

export function PolicyDrawer({
  policy,
  documents,
  onClose,
  onPay,
  onEdit,
  onDelete,
}: {
  policy: Policy;
  /** The policy's documents panel. Supplied by the page, because a feature cannot import another. */
  documents?: ReactNode;
  onClose: () => void;
  onPay: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const late = policy.status === "Overdue";
  const frequency = frequencyLabels[policy.premiumFrequency] ?? policy.premiumFrequency;
  return (
    <DetailsDrawer
      label={`${policy.insurer} policy details`}
      icon={<PolicyIcon kind={policy.kind} large />}
      title={policy.planName || `${policy.insurer} ${policy.kind}`}
      subtitle={policy.insurer}
      badges={
        <>
          <Badge>{policy.kind}</Badge>
          <StatusBadge status={policy.status} />
        </>
      }
      detailsTitle="Policy information"
      details={[
        { label: "Policy number", value: policy.policyNumber || "Not added" },
        { label: "Covered", value: policy.insured || "Not specified" },
        { label: "Policyholder", value: policy.policyholder || "Not specified" },
        { label: "Sum assured", value: policy.sumAssured !== null ? formatCurrency(policy.sumAssured) : "Not added" },
        { label: "Premium", value: `${formatCurrency(policy.premium)} · ${frequency}` },
        { label: "Cover starts", value: policy.startDate ? formatDate(policy.startDate) : "Not added" },
        { label: policy.kind.includes("life") || policy.kind.includes("Life") ? "Matures on" : "Cover valid until", value: policy.endDate ? formatDate(policy.endDate) : "Not added" },
        ...(policy.premiumEndDate ? [{ label: "Last premium on", value: formatDate(policy.premiumEndDate) }] : []),
        { label: "Nominee", value: policy.nominee || "Not added" },
        { label: "Last premium paid", value: policy.lastPaidOn ? formatDate(policy.lastPaidOn) : "Not recorded yet" },
        { label: "Reminder", value: policy.reminderEnabled ? "Enabled" : "Off" },
      ]}
      notes={policy.notes || "No notes added."}
      stackedActions
      actions={
        <>
          {policy.nextPremiumDue && (
            <Button onClick={onPay}>
              <Check size="0.9375rem" />
              Mark premium paid
            </Button>
          )}
          <Button variant="secondary" onClick={onEdit}>
            <Pencil size="0.9375rem" />
            Edit policy
          </Button>
          <Button variant="danger-ghost" onClick={onDelete}>
            <Trash2 size="0.9375rem" />
            Delete policy
          </Button>
        </>
      }
      onClose={onClose}
    >
      <div className={cn("mt-4 rounded-md border border-border bg-muted p-3.5", late && "border-destructive/30 bg-destructive-soft")}>
        <span className="text-2xs text-subtle-foreground">
          {policy.nextPremiumDue ? "Next premium" : policy.premiumFrequency === "Single" ? "Premium (paid once)" : "No premium left to pay"}
        </span>
        <strong className="mt-1 block text-3xl tracking-tight">{formatCurrency(policy.premium)}</strong>
        {policy.nextPremiumDue && policy.daysUntilDue !== null && (
          <div className="mt-2 flex items-center gap-1.5 text-2xs text-muted-foreground">
            <CalendarClock size="0.9375rem" />
            <span>
              Due {formatDate(policy.nextPremiumDue)} · <b className={cn(late && "text-destructive")}>{describeDays(policy.daysUntilDue)}</b>
            </span>
          </div>
        )}
      </div>
      {documents}
    </DetailsDrawer>
  );
}
