"use client";

import { useMemo } from "react";
import { CalendarCheck, ChevronLeft, ChevronRight } from "lucide-react";
import { Button, Card } from "@/shared/ui/primitives";
import { CardButton, EmptyState } from "@/shared/ui/layout";
import { cn } from "@/shared/lib/utils";
import { formatDate, todayISO } from "@/shared/lib/format";
import { formatTime } from "../constants";
import type { Priority, Reminder } from "../types";
import { priorityTone } from "./ReminderIcon";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const dotClass: Record<Priority, string> = {
  High: "bg-destructive",
  Medium: "bg-warning",
  Low: "bg-subtle-foreground",
};

const lineClass = {
  rose: "bg-destructive",
  amber: "bg-warning",
  slate: "bg-subtle-foreground",
  indigo: "bg-primary",
  emerald: "bg-success",
} as const;

const pad = (value: number) => String(value).padStart(2, "0");

/** Shift a "YYYY-MM" month by `delta` months. */
export function shiftMonth(month: string, delta: number): string {
  const [year, number] = month.split("-").map(Number);
  const date = new Date(year, number - 1 + delta, 1);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

/** Sunday-first grid of ISO dates covering whole weeks of `month`; `null` pads the edges. */
function monthGrid(month: string): (string | null)[] {
  const [year, number] = month.split("-").map(Number);
  const lead = new Date(year, number - 1, 1).getDay();
  const length = new Date(year, number, 0).getDate();
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let day = 1; day <= length; day += 1) cells.push(`${month}-${pad(day)}`);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

const monthTitle = (month: string) =>
  new Date(`${month}-01T12:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

export function ReminderCalendar({
  reminders,
  month,
  selectedDate,
  onMonthChange,
  onSelect,
  onOpen,
}: {
  reminders: Reminder[];
  /** Visible month, "YYYY-MM". */
  month: string;
  /** Selected day, "YYYY-MM-DD". */
  selectedDate: string | null;
  onMonthChange: (month: string) => void;
  onSelect: (date: string) => void;
  onOpen: (reminder: Reminder) => void;
}) {
  const today = todayISO();
  const cells = useMemo(() => monthGrid(month), [month]);
  const byDate = useMemo(() => {
    const map = new Map<string, Reminder[]>();
    for (const reminder of reminders) map.set(reminder.dueDate, [...(map.get(reminder.dueDate) ?? []), reminder]);
    return map;
  }, [reminders]);
  const agenda = selectedDate ? (byDate.get(selectedDate) ?? []) : [];

  return (
    <div className="grid border-t border-border lg:grid-cols-[minmax(0,1fr)_17.5rem]">
      <div className="p-3 sm:p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="flex flex-col gap-0.75">
            <h3>{monthTitle(month)}</h3>
            <span className="text-2xs text-subtle-foreground">Monthly reminder schedule</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button variant="icon" ariaLabel="Previous month" onClick={() => onMonthChange(shiftMonth(month, -1))}>
              <ChevronLeft size="1rem" />
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                onMonthChange(today.slice(0, 7));
                onSelect(today);
              }}
            >
              Today
            </Button>
            <Button variant="icon" ariaLabel="Next month" onClick={() => onMonthChange(shiftMonth(month, 1))}>
              <ChevronRight size="1rem" />
            </Button>
          </div>
        </div>
        <div className="grid grid-cols-7 text-center text-3xs font-semibold text-subtle-foreground uppercase">
          {WEEKDAYS.map((day) => (
            <span key={day} className="py-1.5">
              {day}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-px overflow-hidden rounded-md border border-border bg-border">
          {cells.map((date, index) => {
            if (!date) return <span key={`pad-${index}`} className="min-h-14 bg-muted sm:min-h-20" />;
            const items = byDate.get(date) ?? [];
            const isToday = date === today;
            const isSelected = date === selectedDate;
            return (
              <button
                type="button"
                key={date}
                onClick={() => onSelect(date)}
                aria-pressed={isSelected}
                aria-label={`${formatDate(date)}, ${items.length} reminder${items.length === 1 ? "" : "s"}`}
                className={cn(
                  "flex min-h-14 flex-col items-start gap-1 bg-card p-1.5 text-left transition outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset sm:min-h-20 sm:p-2",
                  isSelected && "bg-primary-soft hover:bg-primary-soft",
                )}
              >
                <span
                  className={cn(
                    "grid size-5.5 place-items-center rounded-full text-2xs font-semibold text-foreground",
                    isToday && "bg-primary text-primary-foreground",
                  )}
                >
                  {Number(date.slice(8))}
                </span>
                <span className="flex gap-0.75">
                  {items.slice(0, 3).map((item) => (
                    <i key={item.id} aria-hidden className={cn("size-1.5 rounded-full", dotClass[item.priority])} />
                  ))}
                </span>
                {items[0] && (
                  <small className="hidden w-full truncate text-3xs text-muted-foreground sm:block">
                    {items[0].title}
                  </small>
                )}
              </button>
            );
          })}
        </div>
      </div>
      <aside className="border-t border-border bg-muted p-3 sm:p-4 lg:border-t-0 lg:border-l">
        <div className="mb-2.5 flex items-center justify-between">
          <strong className="text-xs">{selectedDate ? formatDate(selectedDate) : "Select a date"}</strong>
          <span className="text-2xs text-subtle-foreground">
            {agenda.length} reminder{agenda.length === 1 ? "" : "s"}
          </span>
        </div>
        {agenda.length ? (
          <div className="grid gap-2">
            {agenda.map((item) => (
              <CardButton
                key={item.id}
                onClick={() => onOpen(item)}
                className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 p-2.5"
              >
                <span aria-hidden className={cn("h-8 w-1 rounded-full", lineClass[priorityTone(item.priority)])} />
                <span className="flex min-w-0 flex-col gap-0.75">
                  <strong className="truncate text-xs">{item.title}</strong>
                  <small className="truncate text-2xs text-subtle-foreground">
                    {formatTime(item.dueTime)}{item.related && ` · ${item.related}`}
                  </small>
                </span>
                <ChevronRight size="0.9375rem" className="text-subtle-foreground" />
              </CardButton>
            ))}
          </div>
        ) : (
          <Card className="shadow-none">
            <EmptyState
              compact
              icon={CalendarCheck}
              title="No reminders"
              description="There are no reminders for this date."
              className="border-t-0"
            />
          </Card>
        )}
      </aside>
    </div>
  );
}
