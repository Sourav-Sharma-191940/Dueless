import { Info } from "lucide-react";
import { isBackendConfigured } from "@/shared/lib/api/client";

/** Shown only while running without a backend, so nobody mistakes the demo for real security. */
export function SampleModeNotice({ children }: { children: string }) {
  if (isBackendConfigured) return null;
  return (
    <p className="mt-4 flex items-start gap-2 rounded-sm bg-muted p-2.5 text-2xs leading-4 text-subtle-foreground">
      <Info size="0.9375rem" className="mt-px shrink-0" />
      {children}
    </p>
  );
}
