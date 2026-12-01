import { FileText } from "lucide-react";
import { IconTile } from "@/shared/ui/primitives";
import { CardButton } from "@/shared/ui/layout";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import type { DocumentRecord } from "../types";

/** Grid-view tile for one document. */
export function DocumentCard({ record, onOpen }: { record: DocumentRecord; onOpen: () => void }) {
  return (
    <CardButton onClick={onOpen} className="flex min-h-33.75 flex-col items-start p-3.5 sm:min-h-36.25">
      <IconTile size="sm" className="size-7.75">
        <FileText size="1.25rem" />
      </IconTile>
      <span className="mt-3.5 max-w-full truncate text-sm font-semibold text-foreground">{record.name}</span>
      <span className="mt-1 mb-3 max-w-full truncate text-2xs text-subtle-foreground">
        {record.category} · {record.fileType}
      </span>
      <StatusBadge status={record.status} />
    </CardButton>
  );
}
