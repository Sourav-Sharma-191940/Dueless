"use client";

import { Check, Clock3, Pencil, Trash2 } from "lucide-react";
import { Badge, Button } from "@/shared/ui/primitives";
import { DetailsDrawer } from "@/shared/ui/DetailsDrawer";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import { cn } from "@/shared/lib/utils";
import { formatDate } from "@/shared/lib/format";
import { formatTime } from "../constants";
import type { Reminder } from "../types";
import { ReminderIcon, priorityTone } from "./ReminderIcon";

export function ReminderDrawer({
  reminder,
  onClose,
  onComplete,
  onEdit,
  onSnooze,
  onDelete,
}: {
  reminder: Reminder;
  onClose: () => void;
  onComplete: () => void;
  onEdit: () => void;
  onSnooze: () => void;
  onDelete: () => void;
}) {
  const overdue = reminder.status === "Overdue";
  const done = reminder.status === "Completed";
  return (
    <DetailsDrawer
      label={`${reminder.title} details`}
      icon={<ReminderIcon category={reminder.category} large />}
      title={reminder.title}
      subtitle={reminder.description || undefined}
      badges={
        <>
          <Badge tone={priorityTone(reminder.priority)}>{reminder.priority} priority</Badge>
          <StatusBadge status={reminder.status} />
        </>
      }
      detailsTitle="Reminder information"
      details={[
        { label: "Category", value: reminder.category },
        { label: "Related item", value: reminder.related || "None" },
        { label: "Repeat", value: reminder.repeat },
        { label: "Notification", value: reminder.enabled ? reminder.notification : "Disabled" },
      ]}
      notes={reminder.notes || "No notes added."}
      stackedActions
      actions={
        <>
          {!done && (
            <Button onClick={onComplete}>
              <Check size="0.9375rem" />
              Mark as completed
            </Button>
          )}
          <Button variant="secondary" onClick={onEdit}>
            <Pencil size="0.9375rem" />
            Edit reminder
          </Button>
          {!done && (
            <Button variant="secondary" onClick={onSnooze}>
              <Clock3 size="0.9375rem" />
              Snooze for a day
            </Button>
          )}
          <Button variant="danger-ghost" onClick={onDelete}>
            <Trash2 size="0.9375rem" />
            Delete
          </Button>
        </>
      }
      onClose={onClose}
    >
      <div
        className={cn(
          "mt-4 rounded-md border border-border bg-muted p-3.5",
          overdue && "border-destructive/30 bg-destructive-soft",
          done && "border-success-border bg-success-soft",
        )}
      >
        <span className="text-2xs text-subtle-foreground">Due date</span>
        <strong className="mt-1 block text-3xl tracking-tight">{formatDate(reminder.dueDate)}</strong>
        <div className="mt-2 flex items-center gap-1.5 text-2xs text-muted-foreground">
          <Clock3 size="0.9375rem" />
          <span>
            {formatTime(reminder.dueTime)} · <b>{reminder.status}</b>
          </span>
        </div>
      </div>
    </DetailsDrawer>
  );
}
