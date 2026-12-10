"use client";

import { useState } from "react";
import { FileClock } from "lucide-react";
import { FormModal } from "@/shared/ui/FormModal";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import { EmptyState, FilterChips, InfoTile, TableFooter } from "@/shared/ui/layout";
import { DataTable, TBody, TD, TH, THead, TR } from "@/shared/ui/table";
import { formatCurrency, formatDate } from "@/shared/lib/format";
import type { Loan } from "../types";
import { useLoanSchedule } from "../hooks";
import { LoadError } from "@/shared/ui/QueryStates";

const filters = ["All installments", "Upcoming", "Paid", "Overdue"] as const;
type Filter = (typeof filters)[number];

export function ScheduleModal({ loan, onClose }: { loan: Loan; onClose: () => void }) {
  const [filter, setFilter] = useState<Filter>("All installments");
  const { data: schedule = [], isPending, isError, refetch } = useLoanSchedule(loan.id);

  const shown = schedule.filter((item) =>
    filter === "All installments"
      ? true
      : filter === "Upcoming"
        ? ["Upcoming", "Due soon"].includes(item.status)
        : item.status === filter,
  );

  return (
    <FormModal
      title="EMI schedule"
      subtitle={`${loan.name} · ${loan.lender}`}
      label={`${loan.name} EMI schedule`}
      size="lg"
      onClose={onClose}
    >
      <div className="mb-3.5 grid grid-cols-2 gap-2.25 sm:grid-cols-3">
        <InfoTile label="Monthly EMI" value={formatCurrency(loan.emiAmount)} />
        <InfoTile label="Still to repay" value={formatCurrency(loan.outstandingAmount)} />
        <InfoTile label="Remaining" value={`${loan.remainingInstallments} installments`} className="max-sm:col-span-full" />
      </div>

      <div className="flex flex-col items-start gap-3 border-t border-border py-2.5 sm:flex-row sm:items-center sm:justify-between">
        <FilterChips options={filters} value={filter} onChange={setFilter} label="Filter installments" />
        <small className="text-3xs text-subtle-foreground">Every EMI of the loan. Those paid before you added it are marked Paid.</small>
      </div>

      <div className="overflow-hidden rounded-md border border-border">
        {isPending ? (
          <div aria-label="Loading schedule" className="grid min-h-64 content-start">
            {[1, 2, 3, 4].map((row) => (
              <span key={row} className="mx-3 h-13 animate-pulse border-b border-border bg-muted" />
            ))}
          </div>
        ) : isError ? (
          <LoadError what="the schedule" onRetry={() => void refetch()} />
        ) : shown.length === 0 ? (
          <EmptyState
            compact
            icon={FileClock}
            title={`No ${filter.toLowerCase()} installments`}
            description="There are no schedule entries with this status."
            className="border-t-0"
          />
        ) : (
          <DataTable className="sm:min-w-150 sm:[&_td]:h-12.75">
            <THead>
              <TH>Installment</TH>
              <TH>Due date</TH>
              <TH>EMI amount</TH>
              <TH>Still to repay after</TH>
              <TH>Status</TH>
            </THead>
            <TBody>
              {shown.map((item) => (
                <TR key={item.number}>
                  <TD primary className="font-semibold">
                    #{item.number}
                    <span className="sm:hidden"> · {formatDate(item.dueDate)}</span>
                  </TD>
                  <TD label="Due date" hideOnMobile>
                    {formatDate(item.dueDate)}
                  </TD>
                  <TD label="EMI amount">{formatCurrency(item.total)}</TD>
                  <TD label="After this EMI">{formatCurrency(item.balanceAfter)}</TD>
                  <TD label="Status">
                    <StatusBadge status={item.status} dot={false} />
                  </TD>
                </TR>
              ))}
            </TBody>
          </DataTable>
        )}
        <TableFooter compact shown={shown.length} total={schedule.length} noun="installments" />
      </div>
    </FormModal>
  );
}
