import { ChevronDown, ShieldCheck } from "lucide-react";
import { Badge, IconTile, type Tone } from "@/shared/ui/primitives";
import { CardButton } from "@/shared/ui/layout";

/** Clickable row in the "Expiring documents" panel. */
export function ExpiryItem({
  tone,
  title,
  meta,
  badge,
  onOpen,
}: {
  tone: Tone;
  title: string;
  meta: string;
  badge: string;
  onOpen: () => void;
}) {
  return (
    <CardButton
      surface="muted"
      onClick={onOpen}
      className="grid min-h-14.25 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 px-2.5 py-2 text-subtle-foreground sm:grid-cols-[auto_minmax(0,1fr)_auto_auto]"
    >
      <IconTile tone={tone} size="sm" className="size-8.5">
        <ShieldCheck size="1.125rem" />
      </IconTile>
      <span className="flex min-w-0 flex-col gap-0.75">
        <strong className="truncate text-xs text-foreground">{title}</strong>
        <small className="truncate text-2xs text-subtle-foreground">{meta}</small>
      </span>
      <Badge tone={tone} className="max-sm:hidden">
        {badge}
      </Badge>
      <ChevronDown size="1rem" />
    </CardButton>
  );
}
