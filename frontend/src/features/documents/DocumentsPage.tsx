"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Archive,
  Download,
  FileCheck2,
  FileText,
  Files,
  Pencil,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { Badge, Button, Card, IconTile } from "@/shared/ui/primitives";
import { CardHeader, PageHeader } from "@/shared/ui/PageHeader";
import { EmptyState, FilterChips, PageStack, SearchInput, TableFooter, ViewToggle, type ViewMode } from "@/shared/ui/layout";
import { StatCard, StatGrid } from "@/shared/ui/StatCard";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import { ActionMenu } from "@/shared/ui/ActionMenu";
import { CellMain, DataTable, TBody, TD, TH, THead, TR } from "@/shared/ui/table";
import { ConfirmDialog } from "@/shared/ui/ConfirmDialog";
import { ListSkeleton, LoadError } from "@/shared/ui/QueryStates";
import { toast } from "@/shared/ui/toast";
import { exportCsv } from "@/shared/lib/export-csv";
import { formatDate } from "@/shared/lib/format";
import { useDebouncedValue } from "@/shared/lib/use-debounced-value";
import { documentFileUrl } from "./api";
import { ALL_DOCUMENTS, addedOn, categoryFilters, formatBytes } from "./constants";
import {
  useDeleteDocument,
  useDocumentSummary,
  useDocuments,
  useExpiringDocuments,
  useStorageSettings,
} from "./hooks";
import type { DocumentRecord } from "./types";
import { DocumentCard } from "./components/DocumentCard";
import { DocumentDrawer } from "./components/DocumentDrawer";
import { EditDocumentModal } from "./components/EditDocumentModal";
import { ExpiryItem } from "./components/ExpiryItem";
import { StorageCard } from "./components/StorageCard";
import { StorageSettingsModal } from "./components/StorageSettingsModal";
import { UploadModal } from "./components/UploadModal";

const download = (record: DocumentRecord) => window.open(documentFileUrl(record.id), "_blank", "noopener");

/** What the page says when Google sends the browser back after the Drive consent screen. */
const driveMessages: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: "Google Drive connected" },
  cancelled: { ok: false, text: "Google Drive was not connected" },
  error: { ok: false, text: "Couldn't connect Google Drive. Please try again." },
};

export function DocumentsPage() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>(ALL_DOCUMENTS);
  const [view, setView] = useState<ViewMode>("list");
  const [selected, setSelected] = useState<DocumentRecord | null>(null);
  const [editing, setEditing] = useState<DocumentRecord | null>(null);
  const [deleting, setDeleting] = useState<DocumentRecord | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [storageOpen, setStorageOpen] = useState(false);

  const search = useDebouncedValue(query.trim());
  const filters = { search: search || undefined, category: category === ALL_DOCUMENTS ? undefined : category };
  const { data: documents = [], isPending, isError, refetch } = useDocuments(filters);
  const { data: summary } = useDocumentSummary();
  const { data: expiring = [] } = useExpiringDocuments();
  const { data: storage } = useStorageSettings();
  const deleteDocument = useDeleteDocument();

  // Back from Google: say how it went, open the storage panel, and tidy the address bar.
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get("drive");
    if (!result || !(result in driveMessages)) return;
    const { ok, text } = driveMessages[result];
    (ok ? toast.success : toast.error)(text);
    window.history.replaceState(null, "", window.location.pathname);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time reaction to the redirect
    setStorageOpen(true);
  }, []);

  const hasFilters = query !== "" || category !== ALL_DOCUMENTS;
  const clearFilters = () => {
    setQuery("");
    setCategory(ALL_DOCUMENTS);
  };

  const openEdit = (record: DocumentRecord) => {
    setSelected(null);
    setEditing(record);
  };
  const openDelete = (record: DocumentRecord) => {
    setSelected(null);
    setDeleting(record);
  };
  const confirmDelete = () => {
    if (!deleting) return;
    deleteDocument.mutate(deleting.id, {
      onSuccess: () => toast.success("Document deleted"),
      onSettled: () => setDeleting(null),
    });
  };

  const exportDocuments = () =>
    exportCsv("personal-command-center-documents", [
      ["Document", "Category", "Type", "Added On", "Expiry Date", "Status"],
      ...documents.map((item) => [
        item.name,
        item.category,
        item.fileType,
        addedOn(item.createdAt),
        item.expiresOn ? formatDate(item.expiresOn) : "",
        item.status,
      ]),
    ]);

  return (
    <PageStack>
      <PageHeader
        title="Documents"
        subtitle="Securely manage your important personal documents in one place."
        actions={
          <>
            <Button variant="secondary" onClick={exportDocuments}>
              <Download size="1rem" />
              Export
            </Button>
            <Button onClick={() => setUploadOpen(true)}>
              <Upload size="1rem" />
              Upload document
            </Button>
          </>
        }
      />
      <StorageCard
        settings={storage}
        totalBytes={summary?.totalBytes}
        totalDocuments={summary?.totalDocuments}
        onManage={() => setStorageOpen(true)}
      />
      <StatGrid>
        <StatCard
          icon={Files}
          label="Total documents"
          value={summary ? String(summary.totalDocuments) : "—"}
          detail="Across all categories"
          tone="indigo"
        />
        <StatCard
          icon={AlertTriangle}
          label="Expiring soon"
          value={summary ? String(summary.expiringSoon) : "—"}
          detail={`Expiring within ${summary?.expiringWindowDays ?? 30} days${summary && summary.expired > 0 ? ` · ${summary.expired} expired` : ""}`}
          tone="amber"
        />
        <StatCard
          icon={FileCheck2}
          label="Recently added"
          value={summary ? String(summary.addedThisMonth) : "—"}
          detail="Added this month"
          tone="emerald"
        />
        <StatCard
          icon={Archive}
          label="Categories in use"
          value={summary ? String(summary.categoriesInUse) : "—"}
          detail="Out of 7 categories"
          tone="slate"
        />
      </StatGrid>
      <Card>
        <div className="flex flex-col gap-2.25 p-3 sm:gap-3 sm:px-4 sm:pt-3.75 sm:pb-3 lg:flex-row lg:items-center lg:justify-between">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search documents..."
            className="lg:w-67.5"
          />
          <ViewToggle value={view} onChange={setView} />
        </div>
        <FilterChips
          label="Filter by document category"
          options={categoryFilters}
          value={category as (typeof categoryFilters)[number]}
          onChange={setCategory}
          className="gap-1.25 px-3 pb-2.5 sm:px-4 sm:pb-3.25"
        />
        {isPending ? (
          <ListSkeleton label="Loading documents" />
        ) : isError ? (
          <LoadError what="documents" onRetry={() => void refetch()} />
        ) : documents.length === 0 ? (
          hasFilters ? (
            <EmptyState
              icon={Search}
              title="No documents found"
              description="Try a different search term or clear your selected category."
              className="min-h-77.5"
              action={
                <Button variant="secondary" onClick={clearFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={Files}
              title="No documents yet"
              description="Upload your first document to start building your vault."
              className="min-h-77.5"
              action={
                <Button onClick={() => setUploadOpen(true)}>
                  <Upload size="0.9375rem" />
                  Upload document
                </Button>
              }
            />
          )
        ) : view === "list" ? (
          <DataTable className="sm:min-w-212.5">
            <THead>
              <TH>Document</TH>
              <TH>Category</TH>
              <TH>Added on</TH>
              <TH>Expiry date</TH>
              <TH>Status</TH>
              <TH>
                <span className="sr-only">Actions</span>
              </TH>
            </THead>
            <TBody>
              {documents.map((record) => (
                <TR
                  key={record.id}
                  interactive
                  tabIndex={0}
                  onClick={() => setSelected(record)}
                  onKeyDown={(event) => {
                    if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                      event.preventDefault();
                      setSelected(record);
                    }
                  }}
                  className="focus-visible:bg-muted focus-visible:outline-none"
                >
                  <TD primary>
                    <CellMain
                      icon={
                        <IconTile size="sm" className="size-8">
                          <FileText size="1.0625rem" />
                        </IconTile>
                      }
                      title={record.name}
                      subtitle={`${record.fileType} · ${formatBytes(record.sizeBytes)}${record.loanName ? ` · ${record.loanName}` : ""}`}
                    />
                  </TD>
                  <TD label="Category">
                    <Badge tone="slate">{record.category}</Badge>
                  </TD>
                  <TD label="Added">{addedOn(record.createdAt)}</TD>
                  <TD label="Expires" hideOnMobile>
                    {record.expiresOn ? formatDate(record.expiresOn) : "Does not expire"}
                  </TD>
                  <TD label="Status" className="max-sm:self-end max-sm:text-right">
                    <StatusBadge status={record.status} />
                  </TD>
                  <TD actions>
                    <ActionMenu
                      label={`Actions for ${record.name}`}
                      items={[
                        { label: "View details", icon: FileText, onSelect: () => setSelected(record) },
                        { label: "Download", icon: Download, onSelect: () => download(record) },
                        { label: "Edit details", icon: Pencil, onSelect: () => openEdit(record) },
                        { label: "Delete", icon: Trash2, onSelect: () => openDelete(record), danger: true },
                      ]}
                    />
                  </TD>
                </TR>
              ))}
            </TBody>
          </DataTable>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 border-t border-border p-2.5 max-sm:bg-background xs:grid-cols-2 sm:p-4 sm:pt-3.5 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
            {documents.map((record) => (
              <DocumentCard key={record.id} record={record} onOpen={() => setSelected(record)} />
            ))}
          </div>
        )}
        <TableFooter shown={documents.length} total={hasFilters ? documents.length : (summary?.totalDocuments ?? documents.length)} noun="documents" />
      </Card>
      <Card>
        <CardHeader title="Expiring documents" subtitle="Documents that have expired or expire within 30 days" />
        {expiring.length === 0 ? (
          <EmptyState
            compact
            icon={FileCheck2}
            title="Nothing needs attention"
            description="Documents with an expiry date show up here as it gets close."
          />
        ) : (
          <div className="grid grid-cols-1 gap-2.5 px-3 pb-3 sm:px-4 sm:pb-4 md:grid-cols-2">
            {expiring.map((record) => (
              <ExpiryItem
                key={record.id}
                tone={record.status === "Expired" ? "rose" : "amber"}
                title={record.name}
                meta={`${record.category} · ${record.status === "Expired" ? "Expired" : "Expires"} ${record.expiresOn ? formatDate(record.expiresOn) : ""}`}
                badge={record.status}
                onOpen={() => setSelected(record)}
              />
            ))}
          </div>
        )}
      </Card>
      {selected && (
        <DocumentDrawer
          record={selected}
          onClose={() => setSelected(null)}
          onEdit={() => openEdit(selected)}
          onDelete={() => openDelete(selected)}
        />
      )}
      {editing && (
        <EditDocumentModal
          record={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            toast.success("Document updated");
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={<>Delete &ldquo;{deleting.name}&rdquo;?</>}
          description="The file will be removed from storage. This action cannot be undone."
          confirmLabel="Delete document"
          onCancel={() => setDeleting(null)}
          onConfirm={confirmDelete}
        />
      )}
      {uploadOpen && <UploadModal onClose={() => setUploadOpen(false)} />}
      {storageOpen && <StorageSettingsModal onClose={() => setStorageOpen(false)} />}
    </PageStack>
  );
}
