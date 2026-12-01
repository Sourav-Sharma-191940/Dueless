"use client";

import { useMemo, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  Copy,
  Download,
  Eye,
  Pencil,
  Plus,
  ReceiptText,
  RotateCw,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  WalletCards,
} from "lucide-react";
import { Badge, Button, Card, IconTile, SectionHeader } from "@/shared/ui/primitives";
import { CardHeader, PageHeader, PeriodRow } from "@/shared/ui/PageHeader";
import { EmptyState, PageStack, SearchInput, TableFooter, Toolbar, ToolbarFilters } from "@/shared/ui/layout";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import { CellMain, DataTable, TBody, TD, TH, THead, TR } from "@/shared/ui/table";
import { StatCard, StatGrid } from "@/shared/ui/StatCard";
import { Select } from "@/shared/ui/Select";
import { Input } from "@/shared/ui/form";
import { toast } from "@/shared/ui/toast";
import { ConfirmDialog } from "@/shared/ui/ConfirmDialog";
import { ActionMenu } from "@/shared/ui/ActionMenu";
import { cn } from "@/shared/lib/utils";
import { exportCsv } from "@/shared/lib/export-csv";
import { formatCurrency, formatDate, percentChange } from "@/shared/lib/format";
import {
  OVERVIEW_PERIODS,
  customRangeProblem,
  periodRange,
  type DateRange,
  type OverviewPeriod,
} from "@/shared/lib/period";
import { useDebouncedValue } from "@/shared/lib/use-debounced-value";
import { fetchAllTransactions } from "./api";
import {
  ALL_CATEGORIES,
  ALL_METHODS,
  ALL_TYPES,
  paymentMethods,
  sortOptions,
  type SortLabel,
} from "./constants";
import {
  useDeleteTransaction,
  useDuplicateTransaction,
  useTransactionCategories,
  useTransactionSummary,
  useTransactions,
} from "./hooks";
import type { Transaction, TransactionFilters, TransactionType } from "./types";
import { TrendChart } from "./components/TrendChart";
import { CategoryDonut } from "./components/CategoryDonut";
import { TransactionFormModal } from "./components/TransactionFormModal";
import { TransactionDrawer } from "./components/TransactionDrawer";

const PAGE_SIZE = 10;
const CUSTOM = "Custom range";
type Period = OverviewPeriod | typeof CUSTOM;
const PERIOD_CHOICES: readonly Period[] = [...OVERVIEW_PERIODS, CUSTOM];

/** "8.2% lower than the previous period" for a stat card, or a plain note when there is no history. */
function compareText(current: number, previous: number): { text: string; lower: boolean } {
  const change = percentChange(current, previous);
  if (change === null) return { text: "No data for the previous period", lower: false };
  if (change === 0) return { text: "Same as the previous period", lower: false };
  return {
    text: `${Math.abs(change)}% ${change < 0 ? "lower" : "higher"} than the previous period`,
    lower: change < 0,
  };
}

export function ExpensesPage() {
  const [period, setPeriod] = useState<Period>("This month");
  const [custom, setCustom] = useState<DateRange>({ dateFrom: "", dateTo: "" });
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(ALL_CATEGORIES);
  const [type, setType] = useState(ALL_TYPES);
  const [method, setMethod] = useState(ALL_METHODS);
  const [sort, setSort] = useState<SortLabel>("Newest first");
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [selected, setSelected] = useState<Transaction | null>(null);
  const [deleting, setDeleting] = useState<Transaction | null>(null);
  const [exporting, setExporting] = useState(false);

  const customProblem = period === CUSTOM ? customRangeProblem(custom) : null;
  const range: DateRange = period === CUSTOM ? custom : periodRange(period);
  const rangeReady = !customProblem;

  const search = useDebouncedValue(query.trim());
  const filters: TransactionFilters = {
    search: search || undefined,
    type: type === ALL_TYPES ? undefined : (type as TransactionType),
    category: category === ALL_CATEGORIES ? undefined : category,
    paymentMethod: method === ALL_METHODS ? undefined : method,
    dateFrom: range.dateFrom,
    dateTo: range.dateTo,
    ordering: sortOptions[sort],
  };

  const list = useTransactions({ ...filters, page, pageSize: PAGE_SIZE });
  const summary = useTransactionSummary(range.dateFrom, range.dateTo, rangeReady);
  const categories = useTransactionCategories();
  const duplicate = useDuplicateTransaction();
  const remove = useDeleteTransaction();

  const rows = list.data?.rows ?? [];
  const pagination = list.data?.pagination;
  const totals = summary.data;
  const hasFilters = Boolean(search) || category !== ALL_CATEGORIES || type !== ALL_TYPES || method !== ALL_METHODS;

  const expenseCompare = totals ? compareText(totals.totalExpenses, totals.previous.totalExpenses) : null;
  const incomeCompare = totals ? compareText(totals.totalIncome, totals.previous.totalIncome) : null;
  const expenseChange = totals ? percentChange(totals.totalExpenses, totals.previous.totalExpenses) : null;

  /** Changing a filter always returns to the first page. */
  const filterSetter =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value);
      setPage(1);
    };

  const clearFilters = () => {
    setQuery("");
    setCategory(ALL_CATEGORIES);
    setType(ALL_TYPES);
    setMethod(ALL_METHODS);
    setPage(1);
  };

  const exportAll = async () => {
    setExporting(true);
    try {
      const all = await fetchAllTransactions(filters);
      exportCsv("personal-command-center-expenses", [
        ["Description", "Merchant", "Category", "Date", "Payment Method", "Type", "Amount", "Notes"],
        ...all.map((item) => [
          item.description,
          item.merchant,
          item.category,
          item.date,
          item.paymentMethod,
          item.type,
          item.amount,
          item.notes,
        ]),
      ]);
    } catch {
      toast.error("Couldn't export your transactions", { description: "Check your connection and try again." });
    } finally {
      setExporting(false);
    }
  };

  const confirmDelete = () => {
    if (!deleting) return;
    remove.mutate(deleting.id, { onSuccess: () => toast.success("Transaction deleted") });
    setDeleting(null);
  };

  const onDuplicate = (transaction: Transaction) =>
    duplicate.mutate(transaction, { onSuccess: () => toast.success("Transaction duplicated") });

  const periodLabel = period === CUSTOM ? "in this range" : period.toLowerCase();
  const loadingList = list.isPending;
  const noRowsAtAll = !loadingList && !list.isError && rows.length === 0;

  const periodControls = useMemo(
    () => (
      <>
        <Select
          value={period}
          onChange={(value) => {
            setPeriod(value as Period);
            setPage(1);
          }}
          label="Select overview period"
        >
          {PERIOD_CHOICES.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </Select>
        {period === CUSTOM && (
          <span className="flex flex-wrap items-center gap-1.5">
            <Input
              type="date"
              aria-label="Start date"
              value={custom.dateFrom}
              max={custom.dateTo || undefined}
              onChange={(event) => {
                setCustom((current) => ({ ...current, dateFrom: event.target.value }));
                setPage(1);
              }}
              className="h-8.5 w-37 text-2xs"
            />
            <span className="text-2xs">to</span>
            <Input
              type="date"
              aria-label="End date"
              value={custom.dateTo}
              min={custom.dateFrom || undefined}
              onChange={(event) => {
                setCustom((current) => ({ ...current, dateTo: event.target.value }));
                setPage(1);
              }}
              className="h-8.5 w-37 text-2xs"
            />
          </span>
        )}
      </>
    ),
    [period, custom],
  );

  return (
    <PageStack>
      <PageHeader
        title="Expenses"
        subtitle="Track your spending, manage income, and understand where your money goes."
        actions={
          <>
            <Button variant="secondary" onClick={() => void exportAll()} disabled={exporting || !rangeReady}>
              <Download size="1rem" />
              {exporting ? "Exporting..." : "Export"}
            </Button>
            <Button onClick={() => setFormOpen(true)}>
              <Plus size="1rem" />
              Add transaction
            </Button>
          </>
        }
      />

      <PeriodRow label="Overview for">{periodControls}</PeriodRow>
      {customProblem && period === CUSTOM && custom.dateFrom && custom.dateTo && (
        <p role="alert" className="text-xs text-destructive">
          {customProblem}
        </p>
      )}

      <StatGrid>
        <StatCard
          icon={ArrowDownRight}
          label="Total expenses"
          value={totals ? formatCurrency(totals.totalExpenses) : "—"}
          detail={expenseCompare?.text ?? "Loading..."}
          tone="indigo"
          trend={expenseCompare?.lower ? "good" : undefined}
        />
        <StatCard
          icon={ArrowUpRight}
          label="Total income"
          value={totals ? formatCurrency(totals.totalIncome) : "—"}
          detail={incomeCompare?.text ?? "Loading..."}
          tone="emerald"
        />
        <StatCard
          icon={WalletCards}
          label="Net savings"
          value={totals ? formatCurrency(totals.netSavings) : "—"}
          detail="Income minus expenses"
          tone="amber"
        />
        <StatCard
          icon={ReceiptText}
          label="Transactions"
          value={totals ? `${totals.transactionCount} ${totals.transactionCount === 1 ? "transaction" : "transactions"}` : "—"}
          detail="Across all payment methods"
          tone="slate"
        />
      </StatGrid>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 *:min-w-0 lg:grid-cols-[minmax(0,1.25fr)_minmax(22.8125rem,0.75fr)]">
        <Card className="p-3.5 sm:min-h-82.5 sm:p-4.5 lg:min-h-86.5">
          <SectionHeader title="Spending trend" subtitle="Track how your expenses change over time." />
          <div className="mt-2 flex min-h-11.75 items-center gap-2.25">
            <div className="flex flex-col gap-0.5">
              <strong className="text-3xl tracking-tight">
                {totals ? formatCurrency(totals.totalExpenses) : "—"}
              </strong>
              <span className="text-3xs text-subtle-foreground">This period</span>
            </div>
            {expenseChange !== null && expenseChange !== 0 && (
              <Badge tone={expenseChange < 0 ? "emerald" : "rose"}>
                {expenseChange < 0 ? <TrendingDown size="0.8125rem" /> : <TrendingUp size="0.8125rem" />}
                {Math.abs(expenseChange)}%
              </Badge>
            )}
            <div className="ml-auto flex items-center gap-3 text-3xs text-subtle-foreground max-sm:hidden">
              <span className="flex items-center gap-1.25">
                <i aria-hidden className="w-3.25 border-t-2 border-primary-accent" />
                Current
              </span>
              <span className="flex items-center gap-1.25">
                <i aria-hidden className="w-3.25 border-t-2 border-dashed border-border-strong" />
                Previous
              </span>
            </div>
          </div>
          {totals ? (
            <TrendChart trend={totals.trend} granularity={totals.granularity} />
          ) : (
            <div role="status" aria-label="Loading chart" className="mt-2.5 h-47.5 animate-pulse rounded-sm bg-secondary sm:h-55" />
          )}
        </Card>
        <Card className="p-3.5 sm:min-h-82.5 sm:p-4.5 lg:min-h-86.5">
          <SectionHeader title="Spending by category" subtitle={`Where your money went ${periodLabel}.`} />
          {totals ? (
            <CategoryDonut items={totals.byCategory} />
          ) : (
            <div role="status" aria-label="Loading chart" className="mt-4 h-45 animate-pulse rounded-sm bg-secondary" />
          )}
        </Card>
      </div>

      <Card>
        <CardHeader title="Transactions" subtitle={`Your income and expenses ${periodLabel}.`} />
        <Toolbar>
          <SearchInput
            value={query}
            onChange={filterSetter(setQuery)}
            placeholder="Search transactions..."
            className="lg:w-67.5 lg:shrink-0"
          />
          <ToolbarFilters>
            <Select value={category} onChange={filterSetter(setCategory)} label="Filter by category">
              <option>{ALL_CATEGORIES}</option>
              {(categories.data ?? []).map((item) => (
                <option key={item}>{item}</option>
              ))}
            </Select>
            <Select value={type} onChange={filterSetter(setType)} label="Filter by type">
              <option>{ALL_TYPES}</option>
              <option>Expense</option>
              <option>Income</option>
            </Select>
            <Select value={method} onChange={filterSetter(setMethod)} label="Filter by payment method">
              <option>{ALL_METHODS}</option>
              {paymentMethods.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </Select>
            <Select
              value={sort}
              onChange={filterSetter((value: string) => setSort(value as SortLabel))}
              label="Sort transactions"
            >
              {Object.keys(sortOptions).map((item) => (
                <option key={item}>{item}</option>
              ))}
            </Select>
          </ToolbarFilters>
        </Toolbar>

        {loadingList ? (
          <div
            role="status"
            aria-label="Loading transactions"
            className="grid min-h-71.5 content-start border-t border-border"
          >
            {[1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="grid h-15.5 grid-cols-[1.9375rem_1fr_3.75rem] items-center gap-3 border-b border-border px-3 sm:grid-cols-[1.9375rem_minmax(9.375rem,1.4fr)_1fr_1fr_1fr] sm:px-4"
              >
                <i className="size-7.75 animate-pulse rounded-xs bg-secondary" />
                <span className="grid gap-1.5">
                  <b className="h-2 w-30 animate-pulse rounded-xs bg-secondary" />
                  <small className="h-1.5 w-20.5 animate-pulse rounded-xs bg-secondary" />
                </span>
                <em className="h-2 w-[70%] animate-pulse rounded-xs bg-secondary" />
                <em className="h-2 w-[70%] animate-pulse rounded-xs bg-secondary max-sm:hidden" />
                <em className="h-2 w-[70%] animate-pulse rounded-xs bg-secondary max-sm:hidden" />
              </div>
            ))}
          </div>
        ) : list.isError ? (
          <EmptyState
            icon={RotateCw}
            title="Couldn't load transactions"
            description="Something went wrong while fetching them."
            action={
              <Button variant="secondary" onClick={() => void list.refetch()}>
                Try again
              </Button>
            }
          />
        ) : noRowsAtAll ? (
          hasFilters ? (
            <EmptyState
              icon={Search}
              title="No matching transactions"
              description="Try changing your search or filters to find what you're looking for."
              action={
                <Button variant="secondary" onClick={clearFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={ReceiptText}
              title="No transactions yet"
              description={`Nothing recorded ${periodLabel}. Add a transaction to start tracking your cash flow.`}
              action={
                <Button onClick={() => setFormOpen(true)}>
                  <Plus size="0.9375rem" />
                  Add transaction
                </Button>
              }
            />
          )
        ) : (
          <div className={cn("transition-opacity", list.isPlaceholderData && "opacity-60")}>
            <DataTable className="sm:min-w-247.5">
              <THead>
                <TH>Description</TH>
                <TH>Category</TH>
                <TH>Date</TH>
                <TH>Payment method</TH>
                <TH>Type</TH>
                <TH align="right">Amount</TH>
                <TH>
                  <span className="sr-only">Actions</span>
                </TH>
              </THead>
              <TBody>
                {rows.map((transaction) => {
                  const isIncome = transaction.type === "Income";
                  return (
                    <TR key={transaction.id} interactive onClick={() => setSelected(transaction)}>
                      <TD primary>
                        <CellMain
                          icon={
                            <IconTile tone={isIncome ? "emerald" : "indigo"} className="size-7.75 rounded-sm">
                              {isIncome ? <ArrowUpRight size="1rem" /> : <ArrowDownRight size="1rem" />}
                            </IconTile>
                          }
                          title={transaction.description}
                          subtitle={transaction.merchant}
                        />
                      </TD>
                      <TD label="Category">
                        <Badge tone="slate">{transaction.category}</Badge>
                      </TD>
                      <TD label="Date">{formatDate(transaction.date)}</TD>
                      <TD label="Payment" hideOnMobile>
                        {transaction.paymentMethod}
                      </TD>
                      <TD label="Type">
                        <StatusBadge status={transaction.type} tone={isIncome ? "emerald" : "slate"} dot={false} />
                      </TD>
                      <TD
                        label="Amount"
                        align="right"
                        className={cn(
                          "font-bold tabular-nums max-sm:text-right",
                          isIncome ? "text-success" : "text-foreground",
                        )}
                      >
                        {isIncome ? "+" : "−"} {formatCurrency(transaction.amount)}
                      </TD>
                      <TD actions>
                        <ActionMenu
                          label={`Actions for ${transaction.description}`}
                          items={[
                            { label: "View details", icon: Eye, onSelect: () => setSelected(transaction) },
                            { label: "Edit transaction", icon: Pencil, onSelect: () => setEditing(transaction) },
                            { label: "Duplicate transaction", icon: Copy, onSelect: () => onDuplicate(transaction) },
                            {
                              label: "Delete transaction",
                              icon: Trash2,
                              onSelect: () => setDeleting(transaction),
                              danger: true,
                            },
                          ]}
                        />
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </DataTable>
          </div>
        )}
        <TableFooter
          shown={rows.length}
          total={pagination?.total ?? 0}
          noun="transactions"
          page={pagination?.page ?? 1}
          totalPages={pagination?.totalPages ?? 1}
          onPageChange={setPage}
        />
      </Card>

      {(formOpen || editing) && (
        <TransactionFormModal
          transaction={editing ?? undefined}
          onClose={() => {
            setFormOpen(false);
            setEditing(null);
          }}
          onSaved={(_saved, created) => {
            setFormOpen(false);
            setEditing(null);
            toast.success(created ? "Transaction added successfully" : "Transaction updated");
          }}
        />
      )}
      {selected && (
        <TransactionDrawer
          transaction={selected}
          onClose={() => setSelected(null)}
          onEdit={() => {
            setEditing(selected);
            setSelected(null);
          }}
          onDuplicate={() => {
            onDuplicate(selected);
            setSelected(null);
          }}
          onDelete={() => {
            setDeleting(selected);
            setSelected(null);
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={<>Delete &ldquo;{deleting.description}&rdquo;?</>}
          description="This transaction will be removed from your records and totals."
          confirmLabel="Delete transaction"
          onCancel={() => setDeleting(null)}
          onConfirm={confirmDelete}
        />
      )}
    </PageStack>
  );
}
