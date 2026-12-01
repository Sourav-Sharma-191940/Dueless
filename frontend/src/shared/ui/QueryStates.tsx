import { RotateCw } from "lucide-react";
import { Button } from "./primitives";
import { EmptyState } from "./layout";
import { Skeleton } from "./Skeleton";

/** Placeholder rows shown while a collection loads, so the page doesn't flash "nothing here yet". */
export function ListSkeleton({ rows = 3, label }: { rows?: number; label: string }) {
  return (
    <div role="status" aria-label={label} className="grid gap-3 border-t border-border p-3 sm:p-4">
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-16 rounded-md" />
      ))}
    </div>
  );
}

/** Shown in place of a collection that failed to load, with a retry. */
export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <EmptyState
      icon={RotateCw}
      title={`Couldn't load ${what}`}
      description="Something went wrong while fetching them."
      action={
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      }
    />
  );
}
