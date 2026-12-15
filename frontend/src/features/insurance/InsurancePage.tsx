"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Check, Download, ExternalLink, HeartPulse, Pencil, Plus, Search, ShieldCheck, Trash2, Umbrella, WalletCards } from "lucide-react";
import { Badge, Button, Card } from "@/shared/ui/primitives";
import { CardHeader, PageHeader } from "@/shared/ui/PageHeader";
import { EmptyState, PageStack, SearchInput, TableFooter, Toolbar, ToolbarFilters } from "@/shared/ui/layout";
import { Select } from "@/shared/ui/Select";
import { UpcomingPanel } from "@/shared/ui/UpcomingPanel";
import { StatCard, StatGrid } from "@/shared/ui/StatCard";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import { ActionMenu, type ActionMenuItem } from "@/shared/ui/ActionMenu";
import { CellMain, CellStack, DataTable, TBody, TD, TH, THead, TR } from "@/shared/ui/table";
import { ConfirmDialog } from "@/shared/ui/ConfirmDialog";
import { ListSkeleton, LoadError } from "@/shared/ui/QueryStates";
import { toast } from "@/shared/ui/toast";
import { exportCsv } from "@/shared/lib/export-csv";
import { describeDays, formatCompactCurrency, formatCurrency, formatDate } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { frequencyLabels, policyKinds, policyStatuses } from "./constants";
import { useDeletePolicy, usePayPremium, usePolicies, usePolicySummary } from "./hooks";
import type { Policy } from "./types";
import { PolicyDrawer } from "./components/PolicyDrawer";
import { PolicyForm } from "./components/PolicyForm";
import { PolicyIcon } from "./components/PolicyIcon";

const ALL = { kind: "All types", status: "All statuses" } as const;

type FormState = Policy | "new" | null;

export function InsurancePage({
  renderDocuments,
  attachFiles,
}: {
  /** Uploads the files chosen in the Add policy form (supplied by the page route). */
  attachFiles?: (policyId: string, files: File[]) => Promise<string[]>;
  /** What to show for a policy's documents inside its drawer (supplied by the page route). */
  renderDocuments?: (policy: Policy) => ReactNode;
}) {
  const { data: policies = [], isPending, isError, refetch } = usePolicies();
  const { data: summary } = usePolicySummary();
  const pay = usePayPremium();
  const remove = useDeletePolicy();

  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<string>(ALL.kind);
  const [status, setStatus] = useState<string>(ALL.status);
  const [sort, setSort] = useState("Next premium");
  const [form, setForm] = useState<FormState>(null);
  const [selected, setSelected] = useState<Policy | null>(null);
  const [deleting, setDeleting] = useState<Policy | null>(null);

  const visible = useMemo(() => {
    const needle = query.toLowerCase();
    const filtered = policies.filter(
      (policy) =>
        `${policy.insurer} ${policy.planName} ${policy.policyNumber} ${policy.insured}`.toLowerCase().includes(needle) &&
        (kind === ALL.kind || policy.kind === kind) &&
        (status === ALL.status || policy.status === status),
    );
    if (sort === "Premium: high to low") return [...filtered].sort((a, b) => b.premium - a.premium);
    if (sort === "Insurer") return [...filtered].sort((a, b) => a.insurer.localeCompare(b.insurer));
    // Policies with no premium left to pay go last.
    return [...filtered].sort((a, b) => (a.nextPremiumDue ?? "9999").localeCompare(b.nextPremiumDue ?? "9999"));
  }, [policies, query, kind, status, sort]);

  const upcoming = useMemo(
    () =>
      policies
        .filter((p) => p.nextPremiumDue && p.daysUntilDue !== null && p.daysUntilDue <= 30 && p.status !== "Expired" && p.status !== "Matured")
        .sort((a, b) => (a.nextPremiumDue ?? "").localeCompare(b.nextPremiumDue ?? ""))
        .map((p) => ({
          id: p.id,
          icon: <PolicyIcon kind={p.kind} />,
          title: p.planName || p.insurer,
          subtitle: [frequencyLabels[p.premiumFrequency] ?? p.premiumFrequency, p.planName ? p.insurer : p.kind, p.insured].filter(Boolean).join(" · "),
          date: p.nextPremiumDue as string,
          dueLabel: describeDays(p.daysUntilDue as number),
          amount: p.premium,
          urgent: (p.daysUntilDue as number) <= 7,
        })),
    [policies],
  );

  const payPolicy = (policy: Policy) => {
    if (!policy.nextPremiumDue) return;
    pay.mutate(
      { id: policy.id, dueDate: policy.nextPremiumDue },
      { onSuccess: () => toast.success("Premium recorded") },
    );
    setSelected(null);
  };

  const confirmDelete = () => {
    if (!deleting) return;
    remove.mutate(deleting.id, {
      onSuccess: () => toast.success("Policy deleted"),
      onSettled: () => setDeleting(null),
    });
    setSelected(null);
  };

  const editPolicy = (policy: Policy) => {
    setSelected(null);
    setForm(policy);
  };

  const exportPolicies = () =>
    exportCsv("dueless-insurance", [
      ["Insurer", "Plan", "Type", "Policy number", "Covered", "Sum assured", "Premium", "Paid", "Next premium", "Valid until", "Status"],
      ...visible.map((p) => [
        p.insurer,
        p.planName,
        p.kind,
        p.policyNumber,
        p.insured,
        p.sumAssured ?? "",
        p.premium,
        frequencyLabels[p.premiumFrequency] ?? p.premiumFrequency,
        p.nextPremiumDue ? formatDate(p.nextPremiumDue) : "",
        p.endDate ? formatDate(p.endDate) : "",
        p.status,
      ]),
    ]);

  const menuItems = (policy: Policy): ActionMenuItem[] => [
    { label: "View details", icon: ExternalLink, onSelect: () => setSelected(policy) },
    { label: "Edit policy", icon: Pencil, onSelect: () => editPolicy(policy) },
    ...(policy.nextPremiumDue ? [{ label: "Mark premium paid", icon: Check, onSelect: () => payPolicy(policy) }] : []),
    { label: "Delete policy", icon: Trash2, danger: true, onSelect: () => setDeleting(policy) },
  ];

  return (
    <PageStack>
      <PageHeader
        title="Insurance"
        subtitle="Health, life, vehicle and other policies for you and your family, with every premium date."
        actions={
          <>
            <Button variant="secondary" onClick={exportPolicies}>
              <Download size="1rem" />
              Export
            </Button>
            <Button onClick={() => setForm("new")}>
              <Plus size="1rem" />
              Add policy
            </Button>
          </>
        }
      />
      <StatGrid>
        <StatCard
          icon={ShieldCheck}
          label="Active policies"
          value={summary ? String(summary.activeCount) : "—"}
          detail={summary ? (summary.attentionCount ? `${summary.attentionCount} need attention` : "All in good standing") : " "}
          tone="indigo"
        />
        <StatCard
          icon={WalletCards}
          label="Premiums per year"
          value={summary ? formatCurrency(summary.yearlyPremium) : "—"}
          detail={summary ? `${formatCurrency(summary.dueIn30Days)} due in 30 days` : " "}
          tone="amber"
        />
        <StatCard icon={Umbrella} label="Life cover" value={summary ? formatCompactCurrency(summary.lifeCover) : "—"} detail="Term and life policies in force" tone="emerald" />
        <StatCard icon={HeartPulse} label="Health cover" value={summary ? formatCompactCurrency(summary.healthCover) : "—"} detail="Health policies in force" tone="rose" />
      </StatGrid>
      <Card>
        <CardHeader
          title="My policies"
          subtitle="Premium dates, cover and who is insured, in one place."
          action={<Badge shape="pill" tone="indigo">{policies.length} {policies.length === 1 ? "policy" : "policies"}</Badge>}
        />
        <Toolbar>
          <SearchInput value={query} onChange={setQuery} placeholder="Search insurer, plan or person..." className="lg:w-67.5 lg:shrink-0" />
          <ToolbarFilters>
            <Select value={kind} onChange={setKind} label="Filter by type">
              <option>{ALL.kind}</option>
              {policyKinds.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </Select>
            <Select value={status} onChange={setStatus} label="Filter by status">
              <option>{ALL.status}</option>
              {policyStatuses.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </Select>
            <Select value={sort} onChange={setSort} label="Sort policies">
              <option>Next premium</option>
              <option>Premium: high to low</option>
              <option>Insurer</option>
            </Select>
          </ToolbarFilters>
        </Toolbar>
        {isPending ? (
          <ListSkeleton label="Loading policies" />
        ) : isError ? (
          <LoadError what="policies" onRetry={() => void refetch()} />
        ) : visible.length === 0 ? (
          <EmptyState
            icon={policies.length === 0 ? ShieldCheck : Search}
            title={policies.length === 0 ? "No policies yet" : "No matching policies"}
            description={
              policies.length === 0
                ? "Add a policy to keep its premium date, cover and nominee in one place."
                : "Try changing your search term or selected filters."
            }
            action={
              policies.length === 0 ? (
                <Button onClick={() => setForm("new")}>
                  <Plus size="0.9375rem" />
                  Add policy
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQuery("");
                    setKind(ALL.kind);
                    setStatus(ALL.status);
                  }}
                >
                  Clear filters
                </Button>
              )
            }
          />
        ) : (
          <DataTable className="sm:min-w-215">
            <THead>
              <TH>Policy / Insurer</TH>
              <TH>Type</TH>
              <TH>Covered</TH>
              <TH>Premium</TH>
              <TH>Next premium</TH>
              <TH>Cover</TH>
              <TH>Status</TH>
              <TH>
                <span className="sr-only">Actions</span>
              </TH>
            </THead>
            <TBody>
              {visible.map((policy) => (
                <TR key={policy.id} interactive onClick={() => setSelected(policy)}>
                  <TD primary>
                    <CellMain icon={<PolicyIcon kind={policy.kind} />} title={policy.planName || policy.insurer} subtitle={policy.planName ? policy.insurer : policy.policyNumber || policy.kind} />
                  </TD>
                  <TD label="Type">
                    <Badge>{policy.kind}</Badge>
                  </TD>
                  <TD label="Covered" hideOnMobile>
                    {policy.insured || "—"}
                  </TD>
                  <TD label="Premium">
                    <CellStack primary={formatCurrency(policy.premium)} secondary={frequencyLabels[policy.premiumFrequency] ?? policy.premiumFrequency} />
                  </TD>
                  <TD label="Next premium">
                    {policy.nextPremiumDue && policy.daysUntilDue !== null ? (
                      <CellStack
                        primary={formatDate(policy.nextPremiumDue)}
                        secondary={<span className={cn(policy.status === "Overdue" && "text-destructive")}>{describeDays(policy.daysUntilDue)}</span>}
                      />
                    ) : (
                      "—"
                    )}
                  </TD>
                  <TD label="Cover" hideOnMobile>
                    {policy.sumAssured !== null ? formatCompactCurrency(policy.sumAssured) : "—"}
                  </TD>
                  <TD label="Status">
                    <StatusBadge status={policy.status} />
                  </TD>
                  <TD actions>
                    <ActionMenu label={`Actions for ${policy.insurer}`} items={menuItems(policy)} />
                  </TD>
                </TR>
              ))}
            </TBody>
          </DataTable>
        )}
        <TableFooter shown={visible.length} total={policies.length} noun="policies" />
      </Card>
      <UpcomingPanel
        title="Upcoming Premiums"
        subtitle="Premiums due within the next 30 days, or already late."
        emptyTitle="No premiums due"
        items={upcoming}
        onView={(id) => setSelected(policies.find((p) => p.id === id) ?? null)}
      />
      {form && (
        <PolicyForm
          attachFiles={attachFiles}
          policy={form === "new" ? undefined : form}
          onClose={() => setForm(null)}
          onSaved={(_saved, created) => {
            setForm(null);
            toast.success(created ? "Policy added" : "Policy updated");
          }}
        />
      )}
      {selected && (
        <PolicyDrawer
          policy={selected}
          documents={renderDocuments?.(selected)}
          onClose={() => setSelected(null)}
          onPay={() => payPolicy(selected)}
          onEdit={() => editPolicy(selected)}
          onDelete={() => {
            setDeleting(selected);
            setSelected(null);
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={<>Delete &ldquo;{deleting.planName || deleting.insurer}&rdquo;?</>}
          description="This policy and its premium history will be removed. This action cannot be undone."
          confirmLabel="Delete policy"
          cancelLabel="Keep policy"
          onCancel={() => setDeleting(null)}
          onConfirm={confirmDelete}
        />
      )}
    </PageStack>
  );
}
