"use client";

import {
  CalendarClock,
  Check,
  CirclePause,
  CirclePlay,
  ExternalLink,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import { Badge, Button, Overline } from "@/shared/ui/primitives";
import { DetailsDrawer, type DetailItem } from "@/shared/ui/DetailsDrawer";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import { formatCurrency, formatDate } from "@/shared/lib/format";
import { displayStatus } from "../constants";
import type { Subscription } from "../types";
import { ServiceLogo } from "./ServiceLogo";

export function SubscriptionDrawer({
  item,
  onClose,
  onEdit,
  onPaid,
  onTogglePause,
  onCancel,
  onDelete,
}: {
  item: Subscription;
  onClose: () => void;
  onEdit: () => void;
  onPaid: () => void;
  onTogglePause: () => void;
  onCancel: () => void;
  onDelete: () => void;
}) {
  const paused = item.status === "Paused";
  const running = item.status === "Active" || item.status === "Trial";
  const finished = running && !item.paymentDue;
  const details: DetailItem[] = [
    { label: "For", value: item.forWhom || "Not specified" },
    { label: "Mobile, account or consumer number", value: item.accountNumber || "Not specified" },
    { label: "Start date", value: formatDate(item.startDate) },
    { label: "End date", value: item.endDate ? formatDate(item.endDate) : "No end date" },
    { label: "Payment method", value: item.paymentMethod || "Not specified" },
    { label: "Payment account", value: item.paymentAccount || "Not specified" },
    { label: "Last payment", value: item.lastPaidOn ? formatDate(item.lastPaidOn) : "Not recorded yet" },
    { label: "Reminder", value: item.reminderEnabled ? item.reminderTiming : "Off" },
  ];
  if (item.website) {
    details.push({
      label: "Website",
      value: (
        <span className="inline-flex items-center gap-1.25 text-primary">
          {item.website}
          <ExternalLink size="0.75rem" />
        </span>
      ),
    });
  }

  return (
    <DetailsDrawer
      label={`${item.name} details`}
      icon={<ServiceLogo item={item} large />}
      title={item.name}
      subtitle={item.plan}
      badges={
        <>
          <Badge tone="slate" shape="rounded">{item.category}</Badge>
          <StatusBadge status={displayStatus(item)} />
        </>
      }
      detailsTitle="Subscription information"
      details={details}
      notes={item.notes || "No notes added."}
      onClose={onClose}
      stackedActions
      actions={
        <>
          {item.paymentDue && (
            <Button onClick={onPaid}>
              <Check size="0.9375rem" />
              Mark payment as paid
            </Button>
          )}
          <Button variant="secondary" onClick={onEdit}>
            <Pencil size="0.9375rem" />
            Edit subscription
          </Button>
          {item.status !== "Cancelled" && (
            <Button variant="secondary" onClick={onTogglePause}>
              {paused ? <CirclePlay size="0.9375rem" /> : <CirclePause size="0.9375rem" />}
              {paused ? "Resume" : "Pause"}
            </Button>
          )}
          {item.status !== "Cancelled" && (
            <Button variant="danger-ghost" onClick={onCancel}>
              <X size="0.9375rem" />
              Cancel subscription
            </Button>
          )}
          <Button variant="danger-ghost" onClick={onDelete}>
            <Trash2 size="0.9375rem" />
            Delete
          </Button>
        </>
      }
    >
      <div className="mt-4.5 flex flex-col gap-1.5 rounded-md bg-muted p-3.75">
        <Overline>Current subscription</Overline>
        <strong className="text-4xl tracking-tight">
          {formatCurrency(item.amount)}{" "}
          <small className="text-sm font-medium tracking-normal text-subtle-foreground">
            · {item.cycleLabel.toLowerCase()}
          </small>
        </strong>
        <div className="flex items-center gap-1.75 text-2xs text-muted-foreground">
          <CalendarClock size="0.9375rem" />
          <span>
            {finished
              ? item.ended
                ? "Ended on"
                : "Ends on"
              : item.status === "Trial"
                ? "First charge on"
                : running
                  ? "Renews on"
                  : "Next renewal"}{" "}
            <b className="text-foreground">
              {formatDate(finished && item.endDate ? item.endDate : item.renewalDate)}
            </b>
          </span>
        </div>
        {item.status === "Trial" && (
          <small className="text-2xs text-subtle-foreground">
            Free for now. Cancel before this date to avoid being charged {formatCurrency(item.amount)}.
          </small>
        )}
      </div>
    </DetailsDrawer>
  );
}
