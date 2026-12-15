import { Badge, type Tone } from "./primitives";

/**
 * Single source of truth for how a status label is coloured across the app.
 * Unknown statuses fall back to the neutral slate tone.
 */
const statusTones: Record<string, Tone> = {
  // positive
  Active: "emerald",
  Valid: "emerald",
  Paid: "emerald",
  Completed: "emerald",
  // informational
  Trial: "indigo",
  Upcoming: "indigo",
  // needs attention soon
  "Expiring soon": "amber",
  "Expiring Soon": "amber",
  "Maturing soon": "amber",
  "Due soon": "amber",
  "Due today": "amber",
  // negative
  Expired: "rose",
  Cancelled: "rose",
  Overdue: "rose",
  // inactive
  Scheduled: "slate",
  Pending: "slate",
  Snoozed: "slate",
  Paused: "slate",
  Closed: "slate",
  Matured: "slate",
};

export const toneForStatus = (status: string): Tone => statusTones[status] ?? "slate";

export function StatusBadge({
  status,
  tone,
  dot = true,
}: {
  status: string;
  /** Override the mapped tone for one-off cases. */
  tone?: Tone;
  dot?: boolean;
}) {
  return (
    <Badge tone={tone ?? toneForStatus(status)}>
      {dot && <span aria-hidden className="size-1.25 rounded-full bg-current" />}
      {status}
    </Badge>
  );
}
