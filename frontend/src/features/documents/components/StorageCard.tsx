import { HardDrive, Settings2 } from "lucide-react";
import { Button, Card } from "@/shared/ui/primitives";
import { providerLabel, formatBytes } from "../constants";
import type { StorageSettings } from "../types";

/** Where new documents go and how much is stored, with a way to change it. */
export function StorageCard({
  settings,
  totalBytes,
  totalDocuments,
  onManage,
}: {
  settings: StorageSettings | undefined;
  totalBytes: number | undefined;
  totalDocuments: number | undefined;
  onManage: () => void;
}) {
  const usingDrive = settings?.provider === "gdrive";
  return (
    <Card className="flex min-h-13.5 items-center gap-3 px-3 py-2.5 sm:min-h-14.5 sm:px-3.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-sm bg-primary-soft text-primary">
        <HardDrive size="1.125rem" />
      </span>
      <div className="grid min-w-0 flex-1 gap-0.75 text-xs text-muted-foreground">
        <div className="truncate">
          New documents are saved to{" "}
          <strong className="text-sm text-foreground">
            {settings ? providerLabel[usingDrive ? "gdrive" : settings.defaultProvider] : "…"}
          </strong>
          {usingDrive && settings?.google.email && <span> ({settings.google.email})</span>}
        </div>
        <small className="text-2xs text-subtle-foreground">
          {totalDocuments === undefined || totalBytes === undefined
            ? "Loading…"
            : `${totalDocuments} ${totalDocuments === 1 ? "document" : "documents"} · ${formatBytes(totalBytes)}`}
        </small>
      </div>
      <Button variant="secondary" size="sm" onClick={onManage}>
        <Settings2 size="0.9375rem" />
        Storage
      </Button>
    </Card>
  );
}
