"use client";

import { useMemo, useState } from "react";
import { Archive, Check, Download, ExternalLink, Pencil, PiggyBank, Plus, RefreshCw, Search, Trash2, TrendingUp, Wallet, WalletCards } from "lucide-react";
import { Badge, Button, Card } from "@/shared/ui/primitives";
import { CardHeader, PageHeader } from "@/shared/ui/PageHeader";
import { EmptyState, PageStack, SearchInput, TableFooter, Toolbar, ToolbarFilters } from "@/shared/ui/layout";
import { Select } from "@/shared/ui/Select";
import { UpcomingPanel } from "@/shared/ui/UpcomingPanel";
import { StatCard, StatGrid } from "@/shared/ui/StatCard";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import { ActionMenu, type ActionMenuItem } from "@/shared/ui/ActionMenu";
import { ColorDot, DonutRing } from "@/shared/ui/DonutChart";
import { CellMain, CellStack, DataTable, TBody, TD, TH, THead, TR } from "@/shared/ui/table";
import { ConfirmDialog } from "@/shared/ui/ConfirmDialog";
import { ListSkeleton, LoadError } from "@/shared/ui/QueryStates";
import { toast } from "@/shared/ui/toast";
import { colorForRank } from "@/shared/lib/chart";
import { exportCsv } from "@/shared/lib/export-csv";
import { describeDays, formatCurrency, formatDate, todayISO } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { holdingKinds, holdingStatuses } from "./constants";
import { useContribute, useDeleteHolding, useHoldings, useInvestmentSummary, useUpdateHolding } from "./hooks";
import type { Holding } from "./types";
import { GainText, gainLabel } from "./components/GainText";
import { HoldingDrawer } from "./components/HoldingDrawer";
import { HoldingForm } from "./components/HoldingForm";
import { HoldingIcon } from "./components/HoldingIcon";
import { TransactionModal } from "./components/TransactionModal";
import { ValueModal } from "./components/ValueModal";

const ALL = { kind: "All types", status: "All statuses" } as const;

type Dialog = { type: "form"; holding?: Holding } | { type: "money" | "value"; holding: Holding } | null;

export function InvestmentsPage() {
  const { data: holdings = [], isPending, isError, refetch } = useHoldings();
  const { data: summary } = useInvestmentSummary();
  const contribute = useContribute();
  const update = useUpdateHolding();
  const remove = useDeleteHolding();

  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<string>(ALL.kind);
  const [status, setStatus] = useState<string>(ALL.status);
  const [sort, setSort] = useState("Value: high to low");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Holding | null>(null);
  // Read the open holding from the list so the drawer follows every refetch (value, ledger totals).
  const selected = holdings.find((item) => item.id === selectedId) ?? null;

  const visible = useMemo(() => {
    const needle = query.toLowerCase();
    const filtered = holdings.filter(
      (item) =>
        `${item.name} ${item.institution} ${item.owner} ${item.reference}`.toLowerCase().includes(needle) &&
        (kind === ALL.kind || item.kind === kind) &&
        (status === ALL.status || item.status === status),
    );
    if (sort === "Name") return [...filtered].sort((a, b) => a.name.localeCompare(b.name));
    if (sort === "Gain: high to low") return [...filtered].sort((a, b) => b.gain - a.gain);
    return [...filtered].sort((a, b) => b.value - a.value);
  }, [holdings, query, kind, status, sort]);

  const upcoming = useMemo(
    () =>
      holdings
        .filter((h) => h.nextContributionDate && h.daysUntilContribution !== null && h.daysUntilContribution <= 30 && h.status !== "Closed" && h.status !== "Matured")
        .sort((a, b) => (a.nextContributionDate ?? "").localeCompare(b.nextContributionDate ?? ""))
        .map((h) => ({
          id: h.id,
          icon: <HoldingIcon kind={h.kind} />,
          title: h.name,
          subtitle: [h.contributionFrequency, h.institution, h.owner].filter(Boolean).join(" · ") || h.kind,
          date: h.nextContributionDate as string,
          dueLabel: describeDays(h.daysUntilContribution as number),
          amount: h.contribution ?? 0,
          urgent: (h.daysUntilContribution as number) <= 7,
        })),
    [holdings],
  );

  const record = (holding: Holding) => {
    if (!holding.nextContributionDate) return;
    contribute.mutate(
      { id: holding.id, dueDate: holding.nextContributionDate },
      { onSuccess: () => toast.success("Instalment recorded") },
    );
  };

  const toggleClosed = (holding: Holding) =>
    update.mutate(
      { id: holding.id, input: { closedOn: holding.closedOn ? null : todayISO() } },
      { onSuccess: () => toast.success(holding.closedOn ? "Investment reopened" : "Investment marked as closed") },
    );

  const confirmDelete = () => {
    if (!deleting) return;
    remove.mutate(deleting.id, {
      onSuccess: () => toast.success("Investment deleted"),
      onSettled: () => setDeleting(null),
    });
    setSelectedId(null);
  };

  const exportHoldings = () =>
    exportCsv("dueless-investments", [
      ["Name", "Type", "Institution", "Owner", "Invested", "Taken out", "Earned", "Current value", "Gain", "Matures", "Status"],
      ...visible.map((h) => [h.name, h.kind, h.institution, h.owner, h.invested, h.withdrawn, h.income, h.value, h.gain, h.maturityDate ? formatDate(h.maturityDate) : "", h.status]),
    ]);

  const menuItems = (holding: Holding): ActionMenuItem[] => [
    { label: "View details", icon: ExternalLink, onSelect: () => setSelectedId(holding.id) },
    ...(holding.closedOn
      ? []
      : [
          { label: "Add money movement", icon: Plus, onSelect: () => setDialog({ type: "money", holding }) },
          { label: "Update current value", icon: RefreshCw, onSelect: () => setDialog({ type: "value", holding }) },
          ...(holding.nextContributionDate ? [{ label: "Record instalment", icon: Check, onSelect: () => record(holding) }] : []),
        ]),
    { label: "Edit details", icon: Pencil, onSelect: () => setDialog({ type: "form", holding }) },
    { label: holding.closedOn ? "Reopen" : "Mark as closed", icon: Archive, onSelect: () => toggleClosed(holding) },
    { label: "Delete investment", icon: Trash2, danger: true, onSelect: () => setDeleting(holding) },
  ];

  const slices = (summary?.allocation ?? []).map((slice, index) => ({ name: slice.kind, amount: slice.value, color: colorForRank(index) }));
  const total = slices.reduce((sum, slice) => sum + slice.amount, 0);

  return (
    <PageStack>
      <PageHeader
        title="Investments"
        subtitle="Mutual funds, deposits, PPF, gold and more: what you have put in, what it is worth, and what is due next."
        actions={
          <>
            <Button variant="secondary" onClick={exportHoldings}>
              <Download size="1rem" />
              Export
            </Button>
            <Button onClick={() => setDialog({ type: "form" })}>
              <Plus size="1rem" />
              Add investment
            </Button>
          </>
        }
      />
      <StatGrid>
        <StatCard icon={Wallet} label="Current value" value={summary ? formatCurrency(summary.currentValue) : "—"} detail={summary ? `Across ${summary.holdingCount} open ${summary.holdingCount === 1 ? "investment" : "investments"}` : " "} tone="indigo" />
        <StatCard icon={PiggyBank} label="Invested" value={summary ? formatCurrency(summary.invested) : "—"} detail="Money you have put in" tone="amber" />
        <StatCard
          icon={TrendingUp}
          label="Overall gain"
          value={summary ? gainLabel(summary.gain, null) : "—"}
          detail={summary?.gainPercent != null ? `${summary.gainPercent}% on what you invested` : "Based on the values you enter"}
          tone={summary && summary.gain < 0 ? "rose" : "emerald"}
        />
        <StatCard icon={WalletCards} label="Per month" value={summary ? formatCurrency(summary.monthlyCommitment) : "—"} detail={summary?.maturingSoon ? `${summary.maturingSoon} maturing in 30 days` : "In SIPs and instalments"} tone="rose" />
      </StatGrid>
      {slices.length > 1 && (
        <Card>
          <CardHeader title="Where it is invested" subtitle="Share of the current value by type." />
          <div className="flex flex-col items-center gap-5 border-t border-border p-4 sm:flex-row sm:gap-6">
            <DonutRing items={slices} label={`Investments by type, ${formatCurrency(total)} in total`} className="size-36 sm:size-40" holeClassName="inset-4.5">
              <strong className="text-lg tracking-tight">{formatCurrency(total)}</strong>
              <span className="text-3xs text-subtle-foreground">Total value</span>
            </DonutRing>
            <ul className="grid w-full flex-1 gap-2.5">
              {slices.map((slice) => (
                <li key={slice.name} className="grid grid-cols-[0.4375rem_minmax(0,1fr)_auto] items-center gap-2 text-2xs">
                  <ColorDot color={slice.color} />
                  <span className="flex min-w-0 flex-col text-muted-foreground">
                    <span className="truncate">{slice.name}</span>
                    <small className="text-3xs text-subtle-foreground">{total > 0 ? Math.round((slice.amount / total) * 100) : 0}% of total</small>
                  </span>
                  <strong className="text-foreground">{formatCurrency(slice.amount)}</strong>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      )}
      <Card>
        <CardHeader title="My investments" subtitle="Values are the ones you enter; Dueless doesn't fetch prices or give advice." action={<Badge shape="pill" tone="indigo">{holdings.length} {holdings.length === 1 ? "investment" : "investments"}</Badge>} />
        <Toolbar>
          <SearchInput value={query} onChange={setQuery} placeholder="Search name, bank or person..." className="lg:w-67.5 lg:shrink-0" />
          <ToolbarFilters>
            <Select value={kind} onChange={setKind} label="Filter by type">
              <option>{ALL.kind}</option>
              {holdingKinds.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </Select>
            <Select value={status} onChange={setStatus} label="Filter by status">
              <option>{ALL.status}</option>
              {holdingStatuses.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </Select>
            <Select value={sort} onChange={setSort} label="Sort investments">
              <option>Value: high to low</option>
              <option>Gain: high to low</option>
              <option>Name</option>
            </Select>
          </ToolbarFilters>
        </Toolbar>
        {isPending ? (
          <ListSkeleton label="Loading investments" />
        ) : isError ? (
          <LoadError what="investments" onRetry={() => void refetch()} />
        ) : visible.length === 0 ? (
          <EmptyState
            icon={holdings.length === 0 ? PiggyBank : Search}
            title={holdings.length === 0 ? "No investments yet" : "No matching investments"}
            description={holdings.length === 0 ? "Add a fund, deposit or PPF account to see what you have put in and what is due next." : "Try changing your search term or selected filters."}
            action={
              holdings.length === 0 ? (
                <Button onClick={() => setDialog({ type: "form" })}>
                  <Plus size="0.9375rem" />
                  Add investment
                </Button>
              ) : (
                <Button variant="secondary" onClick={() => { setQuery(""); setKind(ALL.kind); setStatus(ALL.status); }}>
                  Clear filters
                </Button>
              )
            }
          />
        ) : (
          <DataTable className="sm:min-w-215">
            <THead>
              <TH>Investment</TH>
              <TH>Type</TH>
              <TH>Invested</TH>
              <TH>Value</TH>
              <TH>Gain</TH>
              <TH>Next</TH>
              <TH>Status</TH>
              <TH>
                <span className="sr-only">Actions</span>
              </TH>
            </THead>
            <TBody>
              {visible.map((holding) => (
                <TR key={holding.id} interactive onClick={() => setSelectedId(holding.id)}>
                  <TD primary>
                    <CellMain icon={<HoldingIcon kind={holding.kind} />} title={holding.name} subtitle={[holding.institution, holding.owner].filter(Boolean).join(" · ") || holding.kind} />
                  </TD>
                  <TD label="Type" hideOnMobile>
                    <Badge>{holding.kind}</Badge>
                  </TD>
                  <TD label="Invested" hideOnMobile>
                    {formatCurrency(holding.invested)}
                  </TD>
                  <TD label="Value">
                    <strong className="text-xs text-foreground">{formatCurrency(holding.value)}</strong>
                  </TD>
                  <TD label="Gain">{holding.invested > 0 ? <GainText gain={holding.gain} percent={holding.gainPercent} /> : "—"}</TD>
                  <TD label="Next" hideOnMobile>
                    {holding.nextContributionDate && holding.daysUntilContribution !== null ? (
                      <CellStack
                        primary={formatDate(holding.nextContributionDate)}
                        secondary={<span className={cn(holding.status === "Overdue" && "text-destructive")}>{describeDays(holding.daysUntilContribution)}</span>}
                      />
                    ) : holding.maturityDate ? (
                      <CellStack primary={formatDate(holding.maturityDate)} secondary="Matures" />
                    ) : (
                      "—"
                    )}
                  </TD>
                  <TD label="Status">
                    <StatusBadge status={holding.status} />
                  </TD>
                  <TD actions>
                    <ActionMenu label={`Actions for ${holding.name}`} items={menuItems(holding)} />
                  </TD>
                </TR>
              ))}
            </TBody>
          </DataTable>
        )}
        <TableFooter shown={visible.length} total={holdings.length} noun="investments" />
      </Card>
      <UpcomingPanel
        title="Upcoming Instalments"
        subtitle="SIPs, deposits and other instalments due within the next 30 days, or already late."
        emptyTitle="No instalments due"
        items={upcoming}
        onView={(id) => setSelectedId(id)}
      />
      {dialog?.type === "form" && (
        <HoldingForm
          holding={dialog.holding}
          onClose={() => setDialog(null)}
          onSaved={(_saved, created) => {
            setDialog(null);
            toast.success(created ? "Investment added" : "Investment updated");
          }}
        />
      )}
      {dialog?.type === "money" && (
        <TransactionModal
          holding={dialog.holding}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            toast.success("Entry saved");
          }}
        />
      )}
      {dialog?.type === "value" && (
        <ValueModal
          holding={dialog.holding}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            toast.success("Value updated");
          }}
        />
      )}
      {selected && !dialog && (
        <HoldingDrawer
          holding={selected}
          onClose={() => setSelectedId(null)}
          onAddMoney={() => setDialog({ type: "money", holding: selected })}
          onUpdateValue={() => setDialog({ type: "value", holding: selected })}
          onContribute={() => record(selected)}
          onToggleClosed={() => toggleClosed(selected)}
          onEdit={() => setDialog({ type: "form", holding: selected })}
          onDelete={() => {
            setDeleting(selected);
            setSelectedId(null);
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={<>Delete &ldquo;{deleting.name}&rdquo;?</>}
          description="This investment and its money movements will be removed. This action cannot be undone."
          confirmLabel="Delete investment"
          cancelLabel="Keep investment"
          onCancel={() => setDeleting(null)}
          onConfirm={confirmDelete}
        />
      )}
    </PageStack>
  );
}
