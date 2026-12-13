import type { ReactNode } from "react";
import { Card } from "@/shared/ui/primitives";
import { CardHeader } from "@/shared/ui/PageHeader";
import { cn } from "@/shared/lib/utils";

/** Titled card holding one group of settings. `footer` is the right-aligned action row. */
export function SettingsSection({
  title,
  subtitle,
  footer,
  tone = "default",
  children,
}: {
  title: string;
  subtitle: string;
  footer?: ReactNode;
  tone?: "default" | "danger";
  children?: ReactNode;
}) {
  return (
    <Card className={cn(tone === "danger" && "border-destructive/30")}>
      <CardHeader title={title} subtitle={subtitle} />
      {children && <div className="border-t border-border p-3 sm:p-4">{children}</div>}
      {footer && (
        <div className="flex items-center justify-end gap-2 rounded-b-lg border-t border-border bg-muted px-3 py-2.5 sm:px-4">
          {footer}
        </div>
      )}
    </Card>
  );
}

/** One label + description on the left, its control on the right (stacked on phones). */
export function SettingRow({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 border-b border-border py-3 first:pt-0 last:border-b-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="flex min-w-0 flex-col gap-0.75">
        <strong className="text-sm">{title}</strong>
        {description && <span className="text-xs text-subtle-foreground">{description}</span>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}
