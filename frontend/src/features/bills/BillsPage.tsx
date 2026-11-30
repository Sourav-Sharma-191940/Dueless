"use client";

import { useMemo, useState } from "react";
import {
  CalendarClock,
  Check,
  CircleAlert,
  Copy,
  Download,
  ExternalLink,
  Pencil,
  Plus,
  ReceiptIndianRupee,
  Search,
  Trash2,
} from "lucide-react";
import { Badge, Button, Card } from "@/shared/ui/primitives";
import { CardHeader, PageHeader, PeriodRow } from "@/shared/ui/PageHeader";
import {
  EmptyState,
  PageStack,
  SearchInput,
  TableFooter,
  Toolbar,
  ToolbarFilters,
  ViewToggle,
  type ViewMode,
} from "@/shared/ui/layout";
import { Select } from "@/shared/ui/Select";
import { StatCard, StatGrid } from "@/shared/ui/StatCard";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import { ActionMenu, type ActionMenuItem } from "@/shared/ui/ActionMenu";
import { CellMain, CellStack, DataTable, TBody, TD, TH, THead, TR } from "@/shared/ui/table";
import { ConfirmDialog } from "@/shared/ui/ConfirmDialog";
import { toast } from "@/shared/ui/toast";
import { exportCsv } from "@/shared/lib/export-csv";
import { describeDays, formatCurrency, formatDate } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import {
  BILLS_TODAY,
  billCategories,
  billDays,
  billFrequencies,
  billStatuses,
  type Bill,
} from "./data";
import {
  useBills,
  useCreateBill,
  useDeleteBill,
  useMarkBillPaid,
  useUpdateBill,
} from "./hooks";
import type { NewBill } from "./api";
import { BillDrawer } from "./components/BillDrawer";
import { BillForm } from "./components/BillForm";
import { BillGridCard } from "./components/BillGridCard";
import { BillIcon } from "./components/BillIcon";
import { UpcomingPayments } from "./components/UpcomingPayments";

const ALL = {
  category: "All categories",
  status: "All statuses",
  due: "All due dates",
  frequency: "All frequencies",
} as const;

const monthOf = (iso: string) => iso.slice(0, 7);
const nextMonthOf = (month: string) => {
  const [year, number] = month.split("-").map(Number);
  return number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, "0")}`;
};

type FormState = Bill | "new" | null;

export function BillsPage() {
  const { data: bills = [] } = useBills();
  const createBill = useCreateBill();
  const updateBill = useUpdateBill();
  const markPaid = useMarkBillPaid();
  const deleteBill = useDeleteBill();

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>(ALL.category);
  const [status, setStatus] = useState<string>(ALL.status);
  const [due, setDue] = useState<string>(ALL.due);
  const [frequency, setFrequency] = useState<string>(ALL.frequency);
  const [sort, setSort] = useState("Due date");
  const [period, setPeriod] = useState("This month");
  const [view, setView] = useState<ViewMode>("list");
  const [form, setForm] = useState<FormState>(null);
  const [selected, setSelected] = useState<Bill | null>(null);
  const [deleting, setDeleting] = useState<Bill | null>(null);

  const visible = useMemo(() => {
    const needle = query.toLowerCase();
    const filtered = bills.filter((bill) => {
      const days = billDays(bill);
      return (
        `${bill.name} ${bill.payee} ${bill.category}`.toLowerCase().includes(needle) &&
        (category === ALL.category || bill.category === category) &&
        (status === ALL.status || bill.status === status) &&
        (frequency === ALL.frequency || bill.frequency === frequency) &&
        (due === ALL.due ||
          (due === "Overdue" && days < 0) ||
          (due === "Next 7 days" && days >= 0 && days <= 7) ||
          (due === "Next 30 days" && days >= 0 && days <= 30))
      );
    });
    if (sort === "Amount: high to low") return [...filtered].sort((a, b) => b.amount - a.amount);
    if (sort === "Name") return [...filtered].sort((a, b) => a.name.localeCompare(b.name));
    return [...filtered].sort((a, b) => a.dueISO.localeCompare(b.dueISO));
  }, [bills, query, category, status, due, frequency, sort]);

  const stats = useMemo(() => {
    const month = period === "Next month" ? nextMonthOf(monthOf(BILLS_TODAY)) : monthOf(BILLS_TODAY);
    const unpaid = bills.filter((bill) => bill.status !== "Paid");
    const inPeriod = (bill: Bill) => monthOf(bill.dueISO) === month;
    const sum = (list: Bill[]) => list.reduce((total, bill) => total + bill.amount, 0);
    return {
      totalDue: sum(unpaid),
      dueInPeriod: sum(unpaid.filter(inPeriod)),
      overdue: bills.filter((bill) => bill.status === "Overdue").length,
      paidInPeriod: sum(bills.filter((bill) => bill.status === "Paid" && inPeriod(bill))),
    };
  }, [bills, period]);

  const upcoming = useMemo(
    () =>
      bills
        .filter((bill) => bill.status !== "Paid" && billDays(bill) <= 30)
        .sort((a, b) => a.dueISO.localeCompare(b.dueISO))
        .slice(0, 4),
    [bills],
  );

  const saveBill = (input: NewBill) => {
    if (form && form !== "new") {
      updateBill.mutate({ ...form, ...input });
      toast.success("Bill updated");
    } else {
      createBill.mutate(input);
      toast.success("Bill added successfully");
    }
    setForm(null);
    setSelected(null);
  };

  const payBill = (bill: Bill) => {
    markPaid.mutate(bill);
    setSelected(null);
    toast.success(`${bill.name} marked as paid`);
  };

  const duplicateBill = (bill: Bill) => {
    createBill.mutate({
      name: `${bill.name} copy`,
      payee: bill.payee,
      category: bill.category,
      amount: bill.amount,
      dueISO: bill.dueISO,
      frequency: bill.frequency,
      payment: bill.payment,
      account: bill.account,
      reminder: bill.reminder,
      notes: bill.notes,
    });
    toast.success("Bill duplicated");
  };

  const confirmDelete = () => {
    if (deleting) deleteBill.mutate(deleting.id);
    setDeleting(null);
    setSelected(null);
    toast.success("Bill deleted");
  };

  const editBill = (bill: Bill) => {
    setSelected(null);
    setForm(bill);
  };

  const exportBills = () =>
    exportCsv("personal-command-center-bills", [
      ["Bill", "Payee", "Category", "Amount", "Due date", "Frequency", "Payment method", "Status"],
      ...visible.map((bill) => [
        bill.name,
        bill.payee,
        bill.category,
        bill.amount,
        formatDate(bill.dueISO),
        bill.frequency,
        bill.payment,
        bill.status,
      ]),
    ]);

  const resetFilters = () => {
    setQuery("");
    setCategory(ALL.category);
    setStatus(ALL.status);
    setDue(ALL.due);
    setFrequency(ALL.frequency);
  };

  const menuItems = (bill: Bill): ActionMenuItem[] => [
    { label: "View details", icon: ExternalLink, onSelect: () => setSelected(bill) },
    { label: "Edit bill", icon: Pencil, onSelect: () => editBill(bill) },
    ...(bill.status === "Paid"
      ? []
      : [{ label: "Mark as paid", icon: Check, onSelect: () => payBill(bill) }]),
    { label: "Duplicate bill", icon: Copy, onSelect: () => duplicateBill(bill) },
    { label: "Delete bill", icon: Trash2, danger: true, onSelect: () => setDeleting(bill) },
  ];

  return (
    <PageStack>
      <PageHeader
        title="Bills & Payments"
        subtitle="Track your bills, manage due dates, and stay on top of upcoming payments."
        actions={
          <>
            <Button variant="secondary" onClick={exportBills}>
              <Download size="1rem" />
              Export
            </Button>
            <Button onClick={() => setForm("new")}>
              <Plus size="1rem" />
              Add bill
            </Button>
          </>
        }
      />
      <PeriodRow label="Payment overview">
        <Select value={period} onChange={setPeriod} label="Select payment period">
          <option>This month</option>
          <option>Next month</option>
        </Select>
      </PeriodRow>
      <StatGrid>
        <StatCard icon={ReceiptIndianRupee} label="Total due" value={formatCurrency(stats.totalDue)} detail="Outstanding bills and payments" tone="indigo" />
        <StatCard icon={CalendarClock} label={period === "Next month" ? "Due next month" : "Due this month"} value={formatCurrency(stats.dueInPeriod)} detail="Unpaid payments in this period" tone="amber" />
        <StatCard icon={CircleAlert} label="Overdue bills" value={`${stats.overdue} ${stats.overdue === 1 ? "bill" : "bills"}`} detail="Require your attention" tone="rose" />
        <StatCard icon={Check} label={period === "Next month" ? "Paid next month" : "Paid this month"} value={formatCurrency(stats.paidInPeriod)} detail="Successfully recorded payments" tone="emerald" />
      </StatGrid>
      <Card>
        <CardHeader
          title="My bills"
          subtitle="View and manage your bills, due dates, and payment status."
          action={<Badge shape="pill" tone="indigo">{bills.length} bills</Badge>}
        />
        <Toolbar>
          <SearchInput value={query} onChange={setQuery} placeholder="Search bills..." className="lg:w-67.5 lg:shrink-0" />
          <ToolbarFilters>
            <Select value={category} onChange={setCategory} label="Filter by category">
              <option>{ALL.category}</option>
              {billCategories.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </Select>
            <Select value={status} onChange={setStatus} label="Filter by status">
              <option>{ALL.status}</option>
              {billStatuses.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </Select>
            <Select value={due} onChange={setDue} label="Filter by due date">
              <option>{ALL.due}</option>
              <option>Next 7 days</option>
              <option>Next 30 days</option>
              <option>Overdue</option>
            </Select>
            <Select value={frequency} onChange={setFrequency} label="Filter by frequency">
              <option>{ALL.frequency}</option>
              {billFrequencies.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </Select>
            <Select value={sort} onChange={setSort} label="Sort bills">
              <option>Due date</option>
              <option>Amount: high to low</option>
              <option>Name</option>
            </Select>
            <ViewToggle value={view} onChange={setView} />
          </ToolbarFilters>
        </Toolbar>
        {visible.length === 0 ? (
          <EmptyState
            icon={bills.length === 0 ? ReceiptIndianRupee : Search}
            title={bills.length === 0 ? "No bills yet" : "No matching bills"}
            description={
              bills.length === 0
                ? "Add your first bill to track due dates and payments."
                : "Try changing your search term or selected filters."
            }
            action={
              bills.length === 0 ? (
                <Button onClick={() => setForm("new")}>
                  <Plus size="0.9375rem" />
                  Add bill
                </Button>
              ) : (
                <Button variant="secondary" onClick={resetFilters}>
                  Clear filters
                </Button>
              )
            }
          />
        ) : view === "list" ? (
          <DataTable className="sm:min-w-215">
            <THead>
              <TH>Bill / Payee</TH>
              <TH>Category</TH>
              <TH>Amount</TH>
              <TH>Due date</TH>
              <TH>Frequency</TH>
              <TH>Payment method</TH>
              <TH>Status</TH>
              <TH>
                <span className="sr-only">Actions</span>
              </TH>
            </THead>
            <TBody>
              {visible.map((bill) => {
                const days = billDays(bill);
                return (
                  <TR key={bill.id} interactive onClick={() => setSelected(bill)}>
                    <TD primary>
                      <CellMain icon={<BillIcon category={bill.category} />} title={bill.name} subtitle={bill.payee} />
                    </TD>
                    <TD label="Category">
                      <Badge>{bill.category}</Badge>
                    </TD>
                    <TD label="Amount">
                      <strong className="text-xs text-foreground">{formatCurrency(bill.amount)}</strong>
                    </TD>
                    <TD label="Due date">
                      <CellStack
                        primary={formatDate(bill.dueISO)}
                        secondary={
                          <span className={cn(bill.status === "Overdue" && "text-destructive")}>
                            {bill.status === "Paid" ? "Paid" : describeDays(days)}
                          </span>
                        }
                      />
                    </TD>
                    <TD label="Frequency" hideOnMobile>
                      {bill.frequency}
                    </TD>
                    <TD label="Payment" hideOnMobile>
                      {bill.payment}
                    </TD>
                    <TD label="Status">
                      <StatusBadge status={bill.status} />
                    </TD>
                    <TD actions>
                      <ActionMenu label={`Actions for ${bill.name}`} items={menuItems(bill)} />
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </DataTable>
        ) : (
          <div className="grid grid-cols-1 gap-3 border-t border-border p-2.5 max-sm:bg-background sm:grid-cols-2 sm:p-4 lg:grid-cols-3 xl:grid-cols-4">
            {visible.map((bill) => (
              <BillGridCard key={bill.id} bill={bill} onOpen={() => setSelected(bill)} />
            ))}
          </div>
        )}
        <TableFooter shown={visible.length} total={bills.length} noun="bills" />
      </Card>
      <UpcomingPayments bills={upcoming} onOpen={setSelected} />
      {form && (
        <BillForm bill={form === "new" ? undefined : form} onClose={() => setForm(null)} onSave={saveBill} />
      )}
      {selected && (
        <BillDrawer
          bill={selected}
          onClose={() => setSelected(null)}
          onPaid={() => payBill(selected)}
          onEdit={() => editBill(selected)}
          onDelete={() => {
            setDeleting(selected);
            setSelected(null);
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={<>Delete &ldquo;{deleting.name}&rdquo;?</>}
          description="This bill and its payment tracking details will be permanently removed. This action cannot be undone."
          confirmLabel="Delete bill"
          cancelLabel="Keep bill"
          onCancel={() => setDeleting(null)}
          onConfirm={confirmDelete}
        />
      )}
    </PageStack>
  );
}
