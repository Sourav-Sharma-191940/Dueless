import { CardButton, Metric } from "@/shared/ui/layout";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import { formatCurrency, formatDate } from "@/shared/lib/format";
import { displayStatus } from "../constants";
import type { Subscription } from "../types";
import { ServiceLogo } from "./ServiceLogo";

/** Grid-view card for one subscription; the whole card opens the details drawer. */
export function SubscriptionGridCard({
  item,
  onOpen,
}: {
  item: Subscription;
  onOpen: () => void;
}) {
  return (
    <CardButton onClick={onOpen} className="flex flex-col gap-2 rounded-lg p-3.5 shadow-card sm:shadow-none">
      <span className="flex items-center justify-between">
        <ServiceLogo item={item} />
        <StatusBadge status={displayStatus(item)} dot={false} />
      </span>
      <strong className="truncate text-md font-bold">{item.name}</strong>
      <small className="text-2xs text-subtle-foreground">
        {[item.plan, item.category, item.forWhom].filter(Boolean).join(" · ")}
      </small>
      <span className="mt-1 grid grid-cols-2 gap-2 border-t border-border pt-2.75">
        <Metric label="Billing" value={`${formatCurrency(item.amount)} · ${item.cycleLabel.toLowerCase()}`} />
        <Metric label="Renews" value={formatDate(item.renewalDate)} />
      </span>
    </CardButton>
  );
}
