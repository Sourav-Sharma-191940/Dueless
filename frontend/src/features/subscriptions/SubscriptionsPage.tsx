"use client";

import { useMemo, useState } from "react";
import {
  CalendarClock,
  Check,
  CirclePause,
  CirclePlay,
  CreditCard,
  Download,
  ExternalLink,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  WalletCards,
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
import { CellMain, CellStack, DataTable, TBody, TD, TH, THead, TR } from "@/shared/ui/table";
import { exportCsv } from "@/shared/lib/export-csv";
import { formatCurrency, formatDate } from "@/shared/lib/format";
import {
  billingFrequencies,
  displayStatus,
  renewalNote,
  statusFilters,
  subscriptionCategories,
} from "./constants";
import {
  useDeleteSubscription,
  useMarkSubscriptionPaid,
  useSubscriptionSummary,
  useSubscriptions,
  useUpcomingRenewals,
  useUpdateSubscription,
} from "./hooks";
import type { Subscription, SubscriptionStatus } from "./types";
import { Select } from "@/shared/ui/Select";
import { toast } from "@/shared/ui/toast";
import { ConfirmDialog } from "@/shared/ui/ConfirmDialog";
import { ActionMenu } from "@/shared/ui/ActionMenu";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import { StatCard, StatGrid } from "@/shared/ui/StatCard";
import { ListSkeleton, LoadError } from "@/shared/ui/QueryStates";
import { ServiceLogo } from "./components/ServiceLogo";
import { SubscriptionGridCard } from "./components/SubscriptionGridCard";
import { RenewalCard } from "./components/RenewalCard";
import { SubscriptionForm } from "./components/SubscriptionForm";
import { SubscriptionDrawer } from "./components/SubscriptionDrawer";

/** How many upcoming renewals the card at the bottom shows. */
const UPCOMING_SHOWN = 4;

export function SubscriptionsPage() {
  const { data: subscriptions = [], isPending, isError, refetch } = useSubscriptions();
  const { data: summary } = useSubscriptionSummary();
  const { data: upcoming = [] } = useUpcomingRenewals();
  const updateSubscription = useUpdateSubscription();
  const deleteSubscription = useDeleteSubscription();
  const markPaid = useMarkSubscriptionPaid();

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All categories");
  const [status, setStatus] = useState("All statuses");
  const [frequency, setFrequency] = useState("All frequencies");
  const [sort, setSort] = useState("Next renewal");
  const [view, setView] = useState<ViewMode>("list");
  const [period, setPeriod] = useState("Monthly estimate");
  const [formItem, setFormItem] = useState<Subscription | "new" | null>(null);
  const [selected, setSelected] = useState<Subscription | null>(null);
  const [confirming, setConfirming] = useState<{
    item: Subscription;
    action: "cancel" | "delete";
  } | null>(null);

  const visible = useMemo(() => {
    const filtered = subscriptions.filter(
      (item) =>
        `${item.name} ${item.plan} ${item.category} ${item.forWhom} ${item.accountNumber}`.toLowerCase().includes(query.toLowerCase()) &&
        (category === "All categories" || item.category === category) &&
        (status === "All statuses" ||
          (status === "Expiring soon" || status === "Ended"
            ? displayStatus(item) === status
            : item.status === status && !item.ended)) &&
        (frequency === "All frequencies" || item.frequency === frequency),
    );
    if (sort === "Amount: high to low") return [...filtered].sort((a, b) => b.amount - a.amount);
    if (sort === "Name") return [...filtered].sort((a, b) => a.name.localeCompare(b.name));
    return [...filtered].sort((a, b) => a.renewalDate.localeCompare(b.renewalDate));
  }, [subscriptions, query, category, status, frequency, sort]);

  const spendingView =
    period === "Annual projection"
      ? { value: summary?.annualProjection, detail: "Projected cost across the next 12 months" }
      : period === "Next 30 days"
        ? { value: summary?.next30Days, detail: "Renewals charging within the next 30 days" }
        : { value: summary?.monthlyEstimate, detail: "Estimated recurring cost each month" };
  const money = (value: number | undefined) => (value === undefined ? "—" : formatCurrency(Math.round(value)));

  const changeStatus = (item: Subscription, next: SubscriptionStatus, message: string) => {
    updateSubscription.mutate(
      { id: item.id, input: { status: next } },
      { onSuccess: () => toast.success(message) },
    );
    setSelected(null);
  };

  const pay = (item: Subscription) => {
    markPaid.mutate(
      { id: item.id, renewalDate: item.renewalDate },
      { onSuccess: () => toast.success(`${item.name} renewal marked as paid`) },
    );
    setSelected(null);
  };

  const confirm = () => {
    if (!confirming) return;
    const { item, action } = confirming;
    const done = { onSettled: () => setConfirming(null) };
    if (action === "delete") {
      deleteSubscription.mutate(item.id, { ...done, onSuccess: () => toast.success("Subscription deleted") });
    } else {
      updateSubscription.mutate(
        { id: item.id, input: { status: "Cancelled" } },
        { ...done, onSuccess: () => toast.success("Subscription cancelled") },
      );
    }
    setSelected(null);
  };

  const exportData = () =>
    exportCsv("personal-command-center-subscriptions", [
      [
        "Subscription",
        "Category",
        "Plan",
        "For",
        "Account number",
        "Amount",
        "Billing cycle",
        "Renewal",
        "End date",
        "Payment method",
        "Status",
      ],
      ...visible.map((item) => [
        item.name,
        item.category,
        item.plan,
        item.forWhom,
        item.accountNumber,
        String(item.amount),
        item.cycleLabel,
        formatDate(item.renewalDate),
        item.endDate ? formatDate(item.endDate) : "",
        item.paymentMethod,
        displayStatus(item),
      ]),
    ]);

  const openEdit = (item: Subscription) => {
    setSelected(null);
    setFormItem(item);
  };

  const resetFilters = () => {
    setQuery("");
    setCategory("All categories");
    setStatus("All statuses");
    setFrequency("All frequencies");
  };

  return (
    <PageStack>
      <PageHeader
        title="Subscriptions"
        subtitle="Manage recurring payments and keep track of upcoming renewals."
        actions={
          <>
            <Button variant="secondary" onClick={exportData}>
              <Download size="1rem" />
              Export
            </Button>
            <Button onClick={() => setFormItem("new")}>
              <Plus size="1rem" />
              Add subscription
            </Button>
          </>
        }
      />

      <PeriodRow label="Spending overview">
        <Select value={period} onChange={setPeriod} label="Select spending period">
          <option>Monthly estimate</option>
          <option>Annual projection</option>
          <option>Next 30 days</option>
        </Select>
      </PeriodRow>

      <StatGrid>
        <StatCard
          icon={WalletCards}
          label="Spending"
          value={money(spendingView.value)}
          detail={spendingView.detail}
          tone="indigo"
        />
        <StatCard
          icon={CreditCard}
          label="Annual spending"
          value={money(summary?.annualProjection)}
          detail="Projected cost across 12 months"
          tone="emerald"
        />
        <StatCard
          icon={CalendarClock}
          label="Upcoming renewals"
          value={summary ? `${summary.upcomingCount} ${summary.upcomingCount === 1 ? "renewal" : "renewals"}` : "—"}
          detail={`Payments due within the next ${summary?.windowDays ?? 30} days`}
          tone="amber"
        />
        <StatCard
          icon={RefreshCw}
          label="Active subscriptions"
          value={summary ? String(summary.activeCount) : "—"}
          detail={summary ? `${summary.pausedCount} paused ${summary.pausedCount === 1 ? "subscription" : "subscriptions"}` : ""}
          tone="slate"
        />
      </StatGrid>

      <Card>
        <CardHeader
          title="My Subscriptions"
          subtitle="Review plans, billing cycles, and renewal dates."
          action={<Badge shape="pill" tone="indigo">{subscriptions.length} services</Badge>}
        />
        <Toolbar>
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search subscriptions..."
            className="lg:w-67.5"
          />
          <ToolbarFilters>
            <Select value={category} onChange={setCategory} label="Filter by category">
              <option>All categories</option>
              {subscriptionCategories.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </Select>
            <Select value={status} onChange={setStatus} label="Filter by status">
              <option>All statuses</option>
              {statusFilters.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </Select>
            <Select value={frequency} onChange={setFrequency} label="Filter by frequency">
              <option>All frequencies</option>
              {billingFrequencies.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </Select>
            <Select value={sort} onChange={setSort} label="Sort subscriptions">
              <option>Next renewal</option>
              <option>Amount: high to low</option>
              <option>Name</option>
            </Select>
            <div className="max-sm:col-span-2 max-sm:justify-self-end">
              <ViewToggle value={view} onChange={setView} label="Change subscription view" />
            </div>
          </ToolbarFilters>
        </Toolbar>

        {isPending ? (
          <ListSkeleton label="Loading subscriptions" />
        ) : isError ? (
          <LoadError what="subscriptions" onRetry={() => void refetch()} />
        ) : visible.length === 0 ? (
          subscriptions.length ? (
            <EmptyState
              icon={Search}
              title="No matching subscriptions"
              description="Try changing your search term or selected filters."
              action={
                <Button variant="secondary" onClick={resetFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={RefreshCw}
              title="No subscriptions added"
              description="Add your first recurring payment to track spending and renewals."
              action={
                <Button onClick={() => setFormItem("new")}>
                  <Plus size="0.9375rem" />
                  Add subscription
                </Button>
              }
            />
          )
        ) : view === "list" ? (
          <DataTable className="sm:min-w-205">
            <THead>
              <TH>Subscription</TH>
              <TH>Category</TH>
              <TH>Billing</TH>
              <TH>Next renewal</TH>
              <TH>Payment method</TH>
              <TH>Status</TH>
              <TH>
                <span className="sr-only">Actions</span>
              </TH>
            </THead>
            <TBody>
              {visible.map((item) => (
                <TR
                  key={item.id}
                  interactive
                  tabIndex={0}
                  onClick={() => setSelected(item)}
                  onKeyDown={(event) => {
                    if (event.target === event.currentTarget && event.key === "Enter") {
                      setSelected(item);
                    }
                  }}
                  className="outline-none focus-visible:bg-muted"
                >
                  <TD primary>
                    <CellMain icon={<ServiceLogo item={item} small />} title={item.name} subtitle={[item.plan, item.forWhom].filter(Boolean).join(" · ")} />
                  </TD>
                  <TD label="Category">
                    <Badge tone="slate">{item.category}</Badge>
                  </TD>
                  <TD label="Billing">
                    <CellStack primary={formatCurrency(item.amount)} secondary={item.cycleLabel} />
                  </TD>
                  <TD label="Next renewal">
                    <CellStack
                      primary={formatDate(item.renewalDate)}
                      secondary={renewalNote(item)}
                    />
                  </TD>
                  <TD label="Payment">{item.paymentMethod || "—"}</TD>
                  <TD label="Status">
                    <StatusBadge status={displayStatus(item)} />
                  </TD>
                  <TD actions>
                    <ActionMenu
                      label={`Actions for ${item.name}`}
                      items={[
                        { label: "View details", icon: ExternalLink, onSelect: () => setSelected(item) },
                        { label: "Edit subscription", icon: Pencil, onSelect: () => openEdit(item) },
                        ...(item.paymentDue
                          ? [{ label: "Mark as paid", icon: Check, onSelect: () => pay(item) }]
                          : []),
                        ...(item.status === "Cancelled"
                          ? []
                          : [
                              item.status === "Paused"
                                ? {
                                    label: "Resume",
                                    icon: CirclePlay,
                                    onSelect: () => changeStatus(item, "Active", "Subscription resumed"),
                                  }
                                : {
                                    label: "Pause",
                                    icon: CirclePause,
                                    onSelect: () => changeStatus(item, "Paused", "Subscription paused"),
                                  },
                            ]),
                        {
                          label: "Delete subscription",
                          icon: Trash2,
                          onSelect: () => setConfirming({ item, action: "delete" }),
                          danger: true,
                        },
                      ]}
                    />
                  </TD>
                </TR>
              ))}
            </TBody>
          </DataTable>
        ) : (
          <div className="grid grid-cols-1 gap-3 border-t border-border p-2.5 max-sm:bg-background sm:grid-cols-2 sm:p-4 sm:pt-3.5 lg:grid-cols-3 2xl:grid-cols-4">
            {visible.map((item) => (
              <SubscriptionGridCard key={item.id} item={item} onOpen={() => setSelected(item)} />
            ))}
          </div>
        )}
        <TableFooter shown={visible.length} total={subscriptions.length} noun="subscriptions" />
      </Card>

      <Card className="overflow-hidden">
        <CardHeader
          title="Upcoming Renewals"
          subtitle={`Payments expected within the next ${summary?.windowDays ?? 30} days.`}
        />
        {upcoming.length === 0 ? (
          <EmptyState
            compact
            icon={CalendarClock}
            title="No upcoming renewals"
            description="You’re all caught up for the next 30 days."
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 border-t border-border p-2.5 sm:p-4 sm:pt-3.5 lg:grid-cols-2">
            {upcoming.slice(0, UPCOMING_SHOWN).map((item) => (
              <RenewalCard
                key={item.id}
                item={item}
                urgent={item.expiringSoon}
                dueLabel={renewalNote(item)}
                onView={() => setSelected(item)}
              />
            ))}
          </div>
        )}
      </Card>

      {formItem && (
        <SubscriptionForm
          item={formItem === "new" ? undefined : formItem}
          onClose={() => setFormItem(null)}
          onSaved={(_saved, created) => {
            setFormItem(null);
            toast.success(created ? "Subscription added successfully" : "Subscription updated");
          }}
        />
      )}
      {selected && (
        <SubscriptionDrawer
          item={selected}
          onClose={() => setSelected(null)}
          onEdit={() => openEdit(selected)}
          onPaid={() => pay(selected)}
          onTogglePause={() =>
            selected.status === "Paused"
              ? changeStatus(selected, "Active", "Subscription resumed")
              : changeStatus(selected, "Paused", "Subscription paused")
          }
          onCancel={() => setConfirming({ item: selected, action: "cancel" })}
          onDelete={() => setConfirming({ item: selected, action: "delete" })}
        />
      )}
      {confirming && (
        <ConfirmDialog
          title={
            confirming.action === "delete"
              ? `Delete “${confirming.item.name}”?`
              : `Cancel “${confirming.item.name}”?`
          }
          description={
            confirming.action === "delete"
              ? "This subscription and its tracking history will be permanently removed. This action cannot be undone."
              : "Future renewals will no longer be tracked as active. You can keep the record for reference."
          }
          confirmLabel={confirming.action === "delete" ? "Delete subscription" : "Cancel subscription"}
          cancelLabel="Keep subscription"
          icon={confirming.action === "delete" ? undefined : <CirclePause size="1.25rem" />}
          onCancel={() => setConfirming(null)}
          onConfirm={confirm}
        />
      )}
    </PageStack>
  );
}
