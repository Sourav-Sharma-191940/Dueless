"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  CalendarClock,
  CircleDollarSign,
  Download,
  Eye,
  Landmark,
  Plus,
  ReceiptIndianRupee,
  Search,
  TrendingDown,
  WalletCards,
} from "lucide-react";
import { Badge, Button, Card, IconTile } from "@/shared/ui/primitives";
import { CardHeader, PageHeader, PeriodRow } from "@/shared/ui/PageHeader";
import { EmptyState, PageStack, SearchInput, Toolbar, ToolbarFilters } from "@/shared/ui/layout";
import { Select } from "@/shared/ui/Select";
import { StatCard, StatGrid } from "@/shared/ui/StatCard";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import { CellMain, DataTable, TBody, TD, TH, THead, TR } from "@/shared/ui/table";
import { ConfirmDialog } from "@/shared/ui/ConfirmDialog";
import { ListSkeleton, LoadError } from "@/shared/ui/QueryStates";
import { toast } from "@/shared/ui/toast";
import { exportCsv } from "@/shared/lib/export-csv";
import { formatCurrency, formatDate } from "@/shared/lib/format";
import { loanTypes } from "./constants";
import { useDeleteLoan, useLoanSummary, useLoans, useUpcomingEmis } from "./hooks";
import type { Loan } from "./types";
import { LoanCard } from "./components/LoanCard";
import { AddLoanModal } from "./components/AddLoanModal";
import { EditLoanModal } from "./components/EditLoanModal";
import { PaymentModal } from "./components/PaymentModal";
import { PaymentHistoryModal } from "./components/PaymentHistoryModal";
import { LoanDrawer } from "./components/LoanDrawer";
import { ScheduleModal } from "./components/ScheduleModal";

export function LoansPage({
  renderDocuments,
  attachFiles,
}: {
  /** Uploads the files chosen in the Add loan form (supplied by the page route). */
  attachFiles?: (loanId: string, files: File[]) => Promise<string[]>;
  /**
   * What to show for a loan's documents inside its drawer. The page supplies it because a feature
   * cannot import another feature (the Documents feature owns that panel).
   */
  renderDocuments?: (loan: Loan) => ReactNode;
}) {
  const { data: loans = [], isPending, isError, refetch } = useLoans();
  const { data: summary } = useLoanSummary();
  const { data: upcoming = [] } = useUpcomingEmis();
  const deleteLoan = useDeleteLoan();

  const [query, setQuery] = useState("");
  const [type, setType] = useState("All loan types");
  const [status, setStatus] = useState("Active loans");
  const [lender, setLender] = useState("All lenders");
  const [sort, setSort] = useState("Next due date");
  const [addOpen, setAddOpen] = useState(false);
  const [selected, setSelected] = useState<Loan | null>(null);
  const [scheduleLoan, setScheduleLoan] = useState<Loan | null>(null);
  const [repaymentLoan, setRepaymentLoan] = useState<Loan | undefined>();
  const [historyLoan, setHistoryLoan] = useState<Loan | null>(null);
  const [editing, setEditing] = useState<Loan | null>(null);
  const [fixing, setFixing] = useState<Loan | null>(null);
  const [deleting, setDeleting] = useState<Loan | null>(null);

  const activeLoans = useMemo(() => loans.filter((loan) => loan.status === "Active"), [loans]);

  const visible = useMemo(() => {
    const filtered = loans.filter(
      (loan) =>
        `${loan.name} ${loan.lender} ${loan.type} ${loan.loanNumber}`.toLowerCase().includes(query.toLowerCase()) &&
        (type === "All loan types" || loan.type === type) &&
        (status === "All statuses" || loan.status === "Active") &&
        (lender === "All lenders" || loan.lender === lender),
    );
    if (sort === "Outstanding balance")
      return [...filtered].sort((a, b) => b.outstandingAmount - a.outstandingAmount);
    if (sort === "Recently added")
      return [...filtered].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return filtered; // the server already orders by next due date
  }, [lender, loans, query, sort, status, type]);

  const confirmDelete = () => {
    if (!deleting) return;
    deleteLoan.mutate(deleting.id, {
      onSuccess: () => toast.success("Loan deleted"),
      onSettled: () => setDeleting(null),
    });
  };

  const exportLoans = () =>
    exportCsv("personal-command-center-loans", [
      ["Loan", "Loan number", "Lender", "Type", "Loan amount", "Service charge", "Total interest", "Still to repay", "EMI", "Next Due", "Status"],
      ...visible.map((loan) => [
        loan.name,
        loan.loanNumber,
        loan.lender,
        loan.type,
        String(loan.loanAmount),
        String(loan.serviceCharge),
        String(loan.totalInterest),
        String(loan.outstandingAmount),
        String(loan.emiAmount),
        loan.nextDueDate ? formatDate(loan.nextDueDate) : "",
        loan.status,
      ]),
    ]);

  const resetFilters = () => {
    setQuery("");
    setType("All loan types");
    setStatus("Active loans");
    setLender("All lenders");
  };

  return (
    <PageStack>
      <PageHeader
        title="Loans & EMIs"
        subtitle="Track your loans, monitor outstanding balances, and manage repayments."
        actions={
          <>
            <Button variant="secondary" onClick={exportLoans}>
              <Download size="1rem" />
              Export
            </Button>
            <Button onClick={() => setAddOpen(true)}>
              <Plus size="1rem" />
              Add loan
            </Button>
          </>
        }
      />

      <PeriodRow label="Portfolio view">
        <Select value={status} onChange={setStatus} label="Filter portfolio status">
          <option>Active loans</option>
          <option>All statuses</option>
        </Select>
      </PeriodRow>

      <StatGrid>
        <StatCard
          icon={CircleDollarSign}
          label="Total outstanding"
          value={summary ? formatCurrency(summary.totalOutstanding) : "—"}
          detail="Still to repay across active loans"
          tone="indigo"
        />
        <StatCard
          icon={CalendarClock}
          label="Monthly EMI"
          value={summary ? formatCurrency(summary.monthlyEmi) : "—"}
          detail="Total monthly installment commitments"
          tone="amber"
        />
        <StatCard
          icon={TrendingDown}
          label="Total repaid"
          value={summary ? formatCurrency(summary.totalRepaid) : "—"}
          detail="Paid back so far across all loans"
          tone="emerald"
        />
        <StatCard
          icon={ReceiptIndianRupee}
          label="Upcoming EMIs"
          value={summary ? `${summary.upcomingCount} ${summary.upcomingCount === 1 ? "payment" : "payments"}` : "—"}
          detail={`Payments due within the next ${summary?.windowDays ?? 30} days`}
          tone="slate"
        />
      </StatGrid>

      <Card>
        <CardHeader
          title="My loans"
          subtitle="Monitor balances, repayments, and upcoming commitments."
          action={
            <Button
              variant="ghost"
              className="max-xs:hidden"
              disabled={activeLoans.length === 0}
              onClick={() => setRepaymentLoan(activeLoans[0])}
            >
              <Plus size="0.875rem" />
              Record repayment
            </Button>
          }
        />
        <Toolbar>
          <SearchInput value={query} onChange={setQuery} placeholder="Search loans..." className="lg:w-67.5" />
          <ToolbarFilters>
            <Select value={type} onChange={setType} label="Filter by loan type">
              <option>All loan types</option>
              {loanTypes.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </Select>
            <Select value={status} onChange={setStatus} label="Filter by status">
              <option>Active loans</option>
              <option>All statuses</option>
            </Select>
            <Select value={lender} onChange={setLender} label="Filter by lender">
              <option>All lenders</option>
              {[...new Set(loans.map((loan) => loan.lender))].map((item) => (
                <option key={item}>{item}</option>
              ))}
            </Select>
            <Select value={sort} onChange={setSort} label="Sort loans" className="sm:min-w-33">
              <option>Next due date</option>
              <option>Outstanding balance</option>
              <option>Recently added</option>
            </Select>
          </ToolbarFilters>
        </Toolbar>
        {isPending ? (
          <ListSkeleton label="Loading loans" />
        ) : isError ? (
          <LoadError what="loans" onRetry={() => void refetch()} />
        ) : visible.length === 0 ? (
          loans.length === 0 ? (
            <EmptyState
              icon={Landmark}
              title="No loans added"
              description="Add your first loan to start tracking outstanding balances and EMI dates."
              action={
                <Button onClick={() => setAddOpen(true)}>
                  <Plus size="0.9375rem" />
                  Add loan
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={Search}
              title="No matching loans"
              description="Try changing your search term or selected filters."
              action={
                <Button variant="secondary" onClick={resetFilters}>
                  Clear filters
                </Button>
              }
            />
          )
        ) : (
          <div className="grid grid-cols-1 gap-3 border-t border-border p-2.5 max-sm:bg-background sm:grid-cols-2 sm:p-4 sm:pt-3.5 lg:grid-cols-3">
            {visible.map((loan) => (
              <LoanCard
                key={loan.id}
                loan={loan}
                onOpen={() => setSelected(loan)}
                onSchedule={() => setScheduleLoan(loan)}
              />
            ))}
          </div>
        )}
        <p className="rounded-b-lg border-t border-border bg-muted px-4 py-2.5 text-3xs leading-3.25 text-subtle-foreground">
          Interest is worked out only when you add a loan. After that, the schedule divides what you still owe into
          EMIs using the amounts you saved, so it may differ slightly from your lender&apos;s statement.
        </p>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader
          title="Upcoming EMIs"
          subtitle={`Payments due within the next ${summary?.windowDays ?? 30} days.`}
          action={<Badge tone="amber">{upcoming.length} upcoming</Badge>}
        />
        {upcoming.length === 0 ? (
          <EmptyState
            compact
            icon={CalendarClock}
            title="No upcoming EMIs"
            description="EMIs due in the next 30 days will appear here."
          />
        ) : (
          <DataTable className="sm:min-w-190">
            <THead>
              <TH>Loan</TH>
              <TH>Lender</TH>
              <TH>Due date</TH>
              <TH>EMI amount</TH>
              <TH>Status</TH>
              <TH align="right">Actions</TH>
            </THead>
            <TBody>
              {upcoming.map((emi) => {
                const loan = loans.find((item) => item.id === emi.loanId);
                return (
                  <TR key={emi.loanId} className={emi.status !== "Upcoming" ? "bg-warning-row" : undefined}>
                    <TD primary>
                      <CellMain
                        icon={
                          <IconTile className="size-7.75 rounded-sm">
                            <WalletCards size="1rem" />
                          </IconTile>
                        }
                        title={emi.loanName}
                        subtitle={`Installment #${emi.installmentNumber}`}
                      />
                    </TD>
                    <TD label="Lender" hideOnMobile>
                      {emi.lender}
                    </TD>
                    <TD label="Due date">{formatDate(emi.dueDate)}</TD>
                    <TD label="Amount" className="max-sm:text-right">
                      {formatCurrency(emi.amount)}
                    </TD>
                    <TD label="Status">
                      <StatusBadge status={emi.status} dot={false} />
                    </TD>
                    <TD align="right" className="max-sm:col-span-full max-sm:text-left">
                      <span className="inline-flex items-center gap-1.25">
                        <Button
                          variant="secondary"
                          size="sm"
                          className="text-primary hover:border-primary-muted hover:bg-primary-soft hover:text-primary"
                          disabled={!loan}
                          onClick={() => setRepaymentLoan(loan)}
                        >
                          Record payment
                        </Button>
                        <Button
                          variant="iconGhost"
                          ariaLabel={`View ${emi.loanName} schedule`}
                          disabled={!loan}
                          onClick={() => setScheduleLoan(loan ?? null)}
                        >
                          <Eye size="1rem" />
                        </Button>
                      </span>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </DataTable>
        )}
      </Card>

      {addOpen && (
        <AddLoanModal
          attachFiles={attachFiles}
          onClose={() => setAddOpen(false)}
          onSaved={() => {
            setAddOpen(false);
            toast.success("Loan added successfully");
          }}
        />
      )}
      {fixing && (
        <AddLoanModal
          loan={fixing}
          onClose={() => setFixing(null)}
          onSaved={() => {
            setFixing(null);
            toast.success("Loan updated");
          }}
        />
      )}
      {editing && (
        <EditLoanModal
          loan={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            toast.success("Loan updated");
          }}
        />
      )}
      {repaymentLoan && (
        <PaymentModal
          loans={activeLoans}
          selectedLoan={repaymentLoan}
          onClose={() => setRepaymentLoan(undefined)}
          onSaved={(kind) => {
            setRepaymentLoan(undefined);
            toast.success(
              kind === "Full prepayment"
                ? "Loan closed"
                : kind === "Part payment"
                  ? "Part payment recorded"
                  : "Repayment recorded successfully",
            );
          }}
        />
      )}
      {selected && (
        <LoanDrawer
          loan={selected}
          documents={renderDocuments?.(selected)}
          onClose={() => setSelected(null)}
          onHistory={() => {
            setHistoryLoan(selected);
            setSelected(null);
          }}
          onSchedule={() => {
            setScheduleLoan(selected);
            setSelected(null);
          }}
          onPay={() => {
            setRepaymentLoan(selected);
            setSelected(null);
          }}
          onEdit={() => {
            setEditing(selected);
            setSelected(null);
          }}
          onFixTerms={() => {
            setFixing(selected);
            setSelected(null);
          }}
          onDelete={() => {
            setDeleting(selected);
            setSelected(null);
          }}
        />
      )}
      {scheduleLoan && <ScheduleModal loan={scheduleLoan} onClose={() => setScheduleLoan(null)} />}
      {historyLoan && <PaymentHistoryModal loan={historyLoan} onClose={() => setHistoryLoan(null)} />}
      {deleting && (
        <ConfirmDialog
          title={<>Delete &ldquo;{deleting.name}&rdquo;?</>}
          description="This loan and its repayment history will be removed. This action cannot be undone."
          confirmLabel="Delete loan"
          onCancel={() => setDeleting(null)}
          onConfirm={confirmDelete}
        />
      )}
    </PageStack>
  );
}
