"use client";

import { History } from "lucide-react";
import { FormModal } from "@/shared/ui/FormModal";
import { Badge } from "@/shared/ui/primitives";
import { EmptyState, TableFooter } from "@/shared/ui/layout";
import { DataTable, TBody, TD, TH, THead, TR } from "@/shared/ui/table";
import { LoadError } from "@/shared/ui/QueryStates";
import { Skeleton } from "@/shared/ui/Skeleton";
import { formatCurrency, formatDate } from "@/shared/lib/format";
import { useLoanPayments } from "../hooks";
import type { Loan, PaymentKind } from "../types";

const tone: Record<PaymentKind, "indigo" | "amber" | "emerald"> = {
  EMI: "indigo",
  "Part payment": "amber",
  "Full prepayment": "emerald",
};

/** Every payment made towards a loan, newest first. */
export function PaymentHistoryModal({ loan, onClose }: { loan: Loan; onClose: () => void }) {
  const { data: payments = [], isPending, isError, refetch } = useLoanPayments(loan.id);

  return (
    <FormModal
      title="Payment history"
      subtitle={`${loan.name} · ${loan.lender}`}
      label={`${loan.name} payment history`}
      size="lg"
      onClose={onClose}
    >
      <div className="overflow-hidden rounded-md border border-border">
        {isPending ? (
          <div role="status" aria-label="Loading payments" className="grid gap-2 p-3">
            {[1, 2, 3].map((row) => (
              <Skeleton key={row} className="h-10" />
            ))}
          </div>
        ) : isError ? (
          <LoadError what="the payments" onRetry={() => void refetch()} />
        ) : payments.length === 0 ? (
          <EmptyState
            compact
            icon={History}
            title="No payments recorded"
            description="Payments you record against this loan will appear here."
            className="border-t-0"
          />
        ) : (
          <DataTable className="sm:min-w-190">
            <THead>
              <TH>Date</TH>
              <TH>Type</TH>
              <TH>Amount</TH>
              <TH>Fee</TH>
              <TH>Still to repay</TH>
              <TH>Reference</TH>
            </THead>
            <TBody>
              {payments.map((payment) => (
                <TR key={payment.id}>
                  <TD primary className="font-semibold">
                    {formatDate(payment.paidOn)}
                  </TD>
                  <TD label="Type">
                    <Badge tone={tone[payment.kind]}>
                      {payment.kind}
                      {payment.installmentNumber !== null && ` #${payment.installmentNumber}`}
                    </Badge>
                  </TD>
                  <TD label="Amount">{formatCurrency(payment.amount)}</TD>
                  <TD label="Fee">{payment.fee > 0 ? formatCurrency(payment.fee) : "—"}</TD>
                  <TD label="Still to repay">{formatCurrency(payment.outstandingAfter)}</TD>
                  <TD label="Reference" hideOnMobile>
                    {payment.reference || "—"}
                  </TD>
                </TR>
              ))}
            </TBody>
          </DataTable>
        )}
        <TableFooter compact shown={payments.length} total={payments.length} noun="payments" />
      </div>
    </FormModal>
  );
}
