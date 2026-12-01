"use client";

import { Download, Eye, FileText, Pencil, Trash2 } from "lucide-react";
import { Badge, Button, IconTile } from "@/shared/ui/primitives";
import { DetailsDrawer } from "@/shared/ui/DetailsDrawer";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import { formatDate } from "@/shared/lib/format";
import { documentFileUrl } from "../api";
import { addedOn, formatBytes, providerLabel } from "../constants";
import type { DocumentRecord } from "../types";

export function DocumentDrawer({
  record,
  onClose,
  onEdit,
  onDelete,
}: {
  record: DocumentRecord;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <DetailsDrawer
      label={`${record.name} details`}
      icon={
        <IconTile size="lg">
          <FileText size="1.5rem" />
        </IconTile>
      }
      title={record.name}
      subtitle={record.originalFilename}
      badges={
        <>
          <Badge tone="indigo">{record.category}</Badge>
          <StatusBadge status={record.status} />
        </>
      }
      detailsTitle="Document information"
      details={[
        { label: "File", value: `${record.fileType} · ${formatBytes(record.sizeBytes)}` },
        { label: "Uploaded", value: addedOn(record.createdAt) },
        { label: "Expiry date", value: record.expiresOn ? formatDate(record.expiresOn) : "Does not expire" },
        { label: "Stored in", value: providerLabel[record.storageProvider] },
        ...(record.loanName ? [{ label: "Loan", value: record.loanName }] : []),
      ]}
      notes={record.notes || "No notes added."}
      onClose={onClose}
      actions={
        <>
          <Button onClick={() => window.open(documentFileUrl(record.id), "_blank", "noopener")}>
            <Download size="1rem" />
            Download
          </Button>
          <Button variant="secondary" onClick={onEdit}>
            <Pencil size="0.9375rem" />
            Edit details
          </Button>
          <Button variant="danger-ghost" onClick={onDelete}>
            <Trash2 size="0.9375rem" />
            Delete
          </Button>
        </>
      }
    >
      <div className="mt-5 flex min-h-44.5 flex-col items-center justify-center rounded-lg border border-dashed border-border-strong bg-muted text-primary-accent">
        <FileText size="2.625rem" />
        <strong className="mt-2.25 text-sm text-foreground">{record.fileType} document</strong>
        <small className="mt-0.75 mb-2.75 max-w-60 text-center text-2xs text-subtle-foreground">
          {record.canPreview ? "Opens in a new tab" : "This file type is downloaded rather than previewed"}
        </small>
        <Button
          variant="secondary"
          disabled={!record.canPreview}
          onClick={() => window.open(documentFileUrl(record.id, true), "_blank", "noopener")}
        >
          <Eye size="0.9375rem" />
          Preview file
        </Button>
      </div>
    </DetailsDrawer>
  );
}
