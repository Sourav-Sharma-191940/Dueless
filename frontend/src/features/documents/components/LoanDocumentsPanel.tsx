"use client";

import { useState } from "react";
import { Download, FileText, Plus, Trash2 } from "lucide-react";
import { Button, IconTile } from "@/shared/ui/primitives";
import { SectionLabel } from "@/shared/ui/DetailsDrawer";
import { ConfirmDialog } from "@/shared/ui/ConfirmDialog";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import { Skeleton } from "@/shared/ui/Skeleton";
import { toast } from "@/shared/ui/toast";
import { documentFileUrl } from "../api";
import { formatBytes } from "../constants";
import { useDeleteDocument, useDocuments } from "../hooks";
import type { DocumentRecord } from "../types";
import { UploadModal } from "./UploadModal";

/** The documents attached to one loan, with upload, download and delete. Shown inside the loan's drawer. */
export function LoanDocumentsPanel({ loanId }: { loanId: string }) {
  const { data: documents = [], isPending, isError, refetch } = useDocuments({ loan: loanId });
  const remove = useDeleteDocument();
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState<DocumentRecord | null>(null);

  return (
    <section aria-label="Loan documents">
      <div className="flex items-center justify-between">
        <SectionLabel>Documents</SectionLabel>
        <Button variant="ghost" size="sm" className="mt-5.5" onClick={() => setUploading(true)}>
          <Plus size="0.875rem" />
          Add document
        </Button>
      </div>
      {isPending ? (
        <Skeleton className="h-12" />
      ) : isError ? (
        <p className="text-xs text-muted-foreground">
          Couldn&apos;t load documents.{" "}
          <button type="button" className="font-semibold text-primary" onClick={() => void refetch()}>
            Try again
          </button>
        </p>
      ) : documents.length === 0 ? (
        <p className="rounded-sm bg-muted p-3 text-xs leading-4 text-muted-foreground">
          No documents yet. Add the loan agreement, sanction letter or statements here.
        </p>
      ) : (
        <ul className="grid gap-1.5">
          {documents.map((record) => (
            <li
              key={record.id}
              className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 rounded-md border border-border p-2.5"
            >
              <IconTile size="sm" className="size-8">
                <FileText size="1rem" />
              </IconTile>
              <span className="grid min-w-0 gap-0.5">
                <strong className="truncate text-xs">{record.name}</strong>
                <small className="truncate text-2xs text-subtle-foreground">
                  {record.fileType} · {formatBytes(record.sizeBytes)}
                </small>
              </span>
              <span className="flex items-center gap-1">
                {record.status !== "Valid" && <StatusBadge status={record.status} dot={false} />}
                <Button
                  variant="iconGhost"
                  ariaLabel={`Download ${record.name}`}
                  onClick={() => window.open(documentFileUrl(record.id), "_blank", "noopener")}
                >
                  <Download size="1rem" />
                </Button>
                <Button variant="iconGhost" ariaLabel={`Delete ${record.name}`} onClick={() => setDeleting(record)}>
                  <Trash2 size="1rem" />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {uploading && <UploadModal loanId={loanId} defaultCategory="Financial" onClose={() => setUploading(false)} />}
      {deleting && (
        <ConfirmDialog
          title={<>Delete &ldquo;{deleting.name}&rdquo;?</>}
          description="The file will be removed from storage. This action cannot be undone."
          confirmLabel="Delete document"
          onCancel={() => setDeleting(null)}
          onConfirm={() =>
            remove.mutate(deleting.id, {
              onSuccess: () => toast.success("Document deleted"),
              onSettled: () => setDeleting(null),
            })
          }
        />
      )}
    </section>
  );
}
