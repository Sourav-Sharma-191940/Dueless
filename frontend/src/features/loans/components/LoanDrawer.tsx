"use client";

import type { ReactNode } from "react";
import { ChevronRight, FileClock, History, Landmark, Pencil, ReceiptIndianRupee, Trash2 } from "lucide-react";
import { Badge, Button, IconTile, Overline } from "@/shared/ui/primitives";
import { DetailsDrawer, type DetailItem } from "@/shared/ui/DetailsDrawer";
import { CardButton, InfoTile } from "@/shared/ui/layout";
import { Progress } from "@/shared/ui/Progress";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import { formatCurrency, formatDate } from "@/shared/lib/format";
import type { Loan } from "../types";

export function LoanDrawer({
  loan,
  documents,
  onClose,
  onSchedule,
  onHistory,
  onPay,
  onEdit,
  onFixTerms,
  onDelete,
}: {
  loan: Loan;
  /** The loan's documents panel. Supplied by the page, because a feature cannot import another. */
  documents?: ReactNode;
  onClose: () => void;
  onSchedule: () => void;
  onHistory: () => void;
  onPay: () => void;
  /** Name, lender, number, rate and notes: any time. */
  onEdit: () => void;
  /** The amounts, tenure and dates: only until a payment is recorded. */
  onFixTerms: () => void;
  onDelete: () => void;
}) {
  const closed = loan.status === "Closed";
  const details: DetailItem[] = [];
  if (loan.loanNumber) details.push({ label: "Loan number", value: loan.loanNumber });
  details.push({ label: "Loan amount", value: formatCurrency(loan.loanAmount) });
  if (loan.serviceCharge > 0) details.push({ label: "Service charge", value: formatCurrency(loan.serviceCharge) });
  if (loan.totalInterest > 0) details.push({ label: "Total interest", value: formatCurrency(loan.totalInterest) });
  details.push({ label: "Total to repay", value: formatCurrency(loan.totalPayable) });
  if (loan.interestRate !== null) details.push({ label: "Interest rate", value: `${loan.interestRate}% p.a.` });
  details.push(
    { label: "Monthly EMI", value: formatCurrency(loan.emiAmount) },
    {
      label: "Loan period",
      value: loan.endDate ? `${formatDate(loan.startDate)} – ${formatDate(loan.endDate)}` : formatDate(loan.startDate),
    },
    { label: "Tenure", value: loan.tenureMonths === null ? "—" : `${loan.tenureMonths} months` },
    { label: "Next EMI due", value: loan.nextDueDate ? formatDate(loan.nextDueDate) : "Fully repaid" },
  );
  if (loan.feesPaid > 0) details.push({ label: "Prepayment fees paid", value: formatCurrency(loan.feesPaid) });

  return (
    <DetailsDrawer
      label={`${loan.name} details`}
      icon={
        <IconTile size="lg">
          <Landmark size="1.4375rem" />
        </IconTile>
      }
      title={loan.name}
      subtitle={loan.lender}
      badges={
        <>
          <Badge tone="indigo">{loan.type}</Badge>
          <StatusBadge status={loan.status} />
        </>
      }
      detailsTitle="Loan information"
      details={details}
      footer={
        <>
          <div className="mt-4 grid grid-cols-2 gap-2.25">
            <InfoTile label="Repaid so far" value={formatCurrency(loan.totalPayable - loan.outstandingAmount)} />
            <InfoTile
              label="Next payment"
              value={loan.nextInstallmentAmount === null ? "—" : formatCurrency(loan.nextInstallmentAmount)}
            />
          </div>
          <CardButton
            surface="accent"
            onClick={onSchedule}
            className="mt-2.5 grid min-h-14.5 w-full grid-cols-[auto_1fr_auto] items-center gap-2.25 px-2.5 py-2 text-subtle-foreground"
          >
            <IconTile className="size-8">
              <FileClock size="1.0625rem" />
            </IconTile>
            <span className="flex flex-col gap-0.75">
              <strong className="text-2xs text-foreground">View EMI schedule</strong>
              <small className="text-3xs">Installments and payment status</small>
            </span>
            <ChevronRight size="1rem" />
          </CardButton>
          <CardButton
            surface="accent"
            onClick={onHistory}
            className="mt-2 grid min-h-14.5 w-full grid-cols-[auto_1fr_auto] items-center gap-2.25 px-2.5 py-2 text-subtle-foreground"
          >
            <IconTile className="size-8">
              <History size="1.0625rem" />
            </IconTile>
            <span className="flex flex-col gap-0.75">
              <strong className="text-2xs text-foreground">Payment history</strong>
              <small className="text-3xs">EMIs, part payments and prepayments</small>
            </span>
            <ChevronRight size="1rem" />
          </CardButton>
          {documents}
        </>
      }
      notes={loan.notes || "No notes added."}
      onClose={onClose}
      actions={
        <>
          {!closed && (
            <Button onClick={onPay}>
              <ReceiptIndianRupee size="0.9375rem" />
              Record payment
            </Button>
          )}
          <Button variant="secondary" onClick={onEdit}>
            <Pencil size="0.9375rem" />
            Edit details
          </Button>
          {loan.termsEditable && (
            <Button variant="secondary" onClick={onFixTerms}>
              Fix loan terms
            </Button>
          )}
          <Button variant="danger-ghost" onClick={onDelete}>
            <Trash2 size="0.9375rem" />
            Delete loan
          </Button>
        </>
      }
    >
      <div className="mt-5 flex flex-col rounded-md bg-muted p-3.75">
        <Overline>Still to repay</Overline>
        <strong className="mt-1.25 mb-2.5 text-4xl tracking-tight">{formatCurrency(loan.outstandingAmount)}</strong>
        <Progress value={loan.progress} label={`${loan.name} repaid`} />
        <small className="mt-1.5 text-3xs text-subtle-foreground">
          {loan.progress}% repaid · {loan.remainingInstallments} installments remaining
        </small>
      </div>
    </DetailsDrawer>
  );
}
