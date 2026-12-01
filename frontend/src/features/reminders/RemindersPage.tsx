"use client";

import { useMemo, useState } from "react";
import {
  BellRing,
  CalendarCheck,
  CalendarClock,
  Calendar,
  Check,
  CircleAlert,
  Clock3,
  Copy,
  Download,
  ExternalLink,
  List,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { Badge, Button, Card } from "@/shared/ui/primitives";
import { CardHeader, PageHeader } from "@/shared/ui/PageHeader";
import {
  EmptyState,
  IconToggle,
  PageStack,
  SearchInput,
  TableFooter,
  Toolbar,
  ToolbarFilters,
  type SegmentOption,
} from "@/shared/ui/layout";
import { Select } from "@/shared/ui/Select";
import { StatCard, StatGrid } from "@/shared/ui/StatCard";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import { ActionMenu, type ActionMenuItem } from "@/shared/ui/ActionMenu";
import { CellMain, CellStack, DataTable, TBody, TD, TH, THead, TR } from "@/shared/ui/table";
import { ConfirmDialog } from "@/shared/ui/ConfirmDialog";
import { ListSkeleton, LoadError } from "@/shared/ui/QueryStates";
import { toast } from "@/shared/ui/toast";
import { exportCsv } from "@/shared/lib/export-csv";
import { formatDate, todayISO } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { formatTime, priorities, reminderCategories, reminderStatuses } from "./constants";
import {
  useCompleteReminder,
  useCreateReminder,
  useDeleteReminder,
  useReminderSummary,
  useReminders,
  useSnoozeReminder,
} from "./hooks";
import type { Reminder } from "./types";
import { ReminderCalendar } from "./components/ReminderCalendar";
import { ReminderDrawer } from "./components/ReminderDrawer";
import { ReminderForm } from "./components/ReminderForm";
import { ReminderIcon, priorityTone } from "./components/ReminderIcon";

const ALL = {
  category: "All categories",
  status: "All statuses",
  priority: "All priorities",
  date: "All dates",
} as const;

type ReminderView = "list" | "calendar";
const viewOptions: SegmentOption<ReminderView>[] = [
  { value: "list", icon: List, label: "List view" },
  { value: "calendar", icon: Calendar, label: "Calendar view" },
];

type FormState = Reminder | "new" | null;

const plural = (n: number) => `${n} ${n === 1 ? "reminder" : "reminders"}`;
const money = (n: number | undefined) => (n === undefined ? "—" : plural(n));

export function RemindersPage() {
  const { data: reminders = [], isPending, isError, refetch } = useReminders();
  const { data: summary } = useReminderSummary();
  const createReminder = useCreateReminder();
  const completeReminder = useCompleteReminder();
  const snoozeReminder = useSnoozeReminder();
  const deleteReminder = useDeleteReminder();

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>(ALL.category);
  const [status, setStatus] = useState<string>(ALL.status);
  const [priority, setPriority] = useState<string>(ALL.priority);
  const [dateRange, setDateRange] = useState<string>(ALL.date);
  const [sort, setSort] = useState("Due date");
  const [view, setView] = useState<ReminderView>("list");
  const [month, setMonth] = useState(() => todayISO().slice(0, 7));
  const [selectedDate, setSelectedDate] = useState<string | null>(() => todayISO());
  const [form, setForm] = useState<FormState>(null);
  const [selected, setSelected] = useState<Reminder | null>(null);
  const [deleting, setDeleting] = useState<Reminder | null>(null);

  const visible = useMemo(() => {
    const needle = query.toLowerCase();
    const filtered = reminders.filter(
      (item) =>
        `${item.title} ${item.related} ${item.category}`.toLowerCase().includes(needle) &&
        (category === ALL.category || item.category === category) &&
        (status === ALL.status || item.status === status) &&
        (priority === ALL.priority || item.priority === priority) &&
        // The date filters read the server's status, so they agree with what each row shows.
        (dateRange === ALL.date ||
          (dateRange === "Today" && item.status === "Due today") ||
          (dateRange === "Next 7 days" && (item.status === "Due today" || item.status === "Upcoming")) ||
          (dateRange === "Overdue" && item.status === "Overdue")),
    );
    if (sort === "Priority")
      return [...filtered].sort((a, b) => priorities.indexOf(a.priority) - priorities.indexOf(b.priority));
    if (sort === "Name") return [...filtered].sort((a, b) => a.title.localeCompare(b.title));
    return filtered; // the server already orders by due date and time
  }, [reminders, query, category, status, priority, dateRange, sort]);

  const complete = (reminder: Reminder) => {
    completeReminder.mutate(
      { id: reminder.id, dueDate: reminder.dueDate },
      {
        onSuccess: (done) =>
          toast.success(
            done.next
              ? `Marked as completed. Next one is on ${formatDate(done.next.dueDate)}`
              : "Reminder marked as completed",
          ),
      },
    );
    setSelected(null);
  };

  const snooze = (reminder: Reminder, days: number) => {
    snoozeReminder.mutate(
      { id: reminder.id, days },
      { onSuccess: () => toast.success(days === 1 ? "Snoozed for a day" : `Snoozed for ${days} days`) },
    );
    setSelected(null);
  };

  const duplicate = (reminder: Reminder) =>
    createReminder.mutate(
      {
        title: `${reminder.title} copy`,
        description: reminder.description,
        related: reminder.related,
        category: reminder.category,
        dueDate: reminder.dueDate,
        dueTime: reminder.dueTime,
        priority: reminder.priority,
        repeat: reminder.repeat,
        notification: reminder.notification,
        enabled: reminder.enabled,
        notes: reminder.notes,
      },
      { onSuccess: () => toast.success("Reminder duplicated") },
    );

  const confirmDelete = () => {
    if (!deleting) return;
    deleteReminder.mutate(deleting.id, {
      onSuccess: () => toast.success("Reminder deleted"),
      onSettled: () => setDeleting(null),
    });
    setSelected(null);
  };

  const edit = (reminder: Reminder) => {
    setSelected(null);
    setForm(reminder);
  };

  const exportReminders = () =>
    exportCsv("personal-command-center-reminders", [
      ["Reminder", "Related item", "Category", "Due", "Time", "Priority", "Status"],
      ...visible.map((item) => [
        item.title,
        item.related,
        item.category,
        formatDate(item.dueDate),
        formatTime(item.dueTime),
        item.priority,
        item.status,
      ]),
    ]);

  const resetFilters = () => {
    setQuery("");
    setCategory(ALL.category);
    setStatus(ALL.status);
    setPriority(ALL.priority);
    setDateRange(ALL.date);
  };

  const menuItems = (item: Reminder): ActionMenuItem[] => [
    { label: "View details", icon: ExternalLink, onSelect: () => setSelected(item) },
    { label: "Edit reminder", icon: Pencil, onSelect: () => edit(item) },
    ...(item.status === "Completed"
      ? []
      : [
          { label: "Mark completed", icon: Check, onSelect: () => complete(item) },
          { label: "Snooze for a day", icon: Clock3, onSelect: () => snooze(item, 1) },
          { label: "Snooze for a week", icon: Clock3, onSelect: () => snooze(item, 7) },
        ]),
    { label: "Duplicate", icon: Copy, onSelect: () => duplicate(item) },
    { label: "Delete reminder", icon: Trash2, danger: true, onSelect: () => setDeleting(item) },
  ];

  return (
    <PageStack>
      <PageHeader
        title="Reminders"
        subtitle="Never miss an important payment, renewal, or personal task."
        actions={
          <>
            <Button variant="secondary" onClick={exportReminders}>
              <Download size="1rem" />
              Export
            </Button>
            <Button onClick={() => setForm("new")}>
              <Plus size="1rem" />
              Add reminder
            </Button>
          </>
        }
      />

      <StatGrid>
        <StatCard icon={BellRing} label="Due today" value={money(summary?.dueToday)} detail="Require attention today" tone="amber" />
        <StatCard icon={CalendarClock} label="Upcoming" value={money(summary?.upcoming)} detail="Due within the next 7 days" tone="indigo" />
        <StatCard icon={CircleAlert} label="Overdue" value={money(summary?.overdue)} detail="Need attention" tone="rose" />
        <StatCard icon={CalendarCheck} label="Completed" value={money(summary?.completed)} detail="Marked as done" tone="emerald" />
      </StatGrid>

      <Card>
        <CardHeader
          title="My reminders"
          subtitle="Keep important payments, renewals, and tasks on schedule."
          action={
            <Badge shape="pill" tone="indigo">
              {summary ? summary.active : "—"} active
            </Badge>
          }
        />
        <Toolbar>
          <SearchInput value={query} onChange={setQuery} placeholder="Search reminders..." className="lg:w-67.5 lg:shrink-0" />
          <ToolbarFilters>
            <Select value={category} onChange={setCategory} label="Filter by category">
              <option>{ALL.category}</option>
              {reminderCategories.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </Select>
            <Select value={status} onChange={setStatus} label="Filter by status">
              <option>{ALL.status}</option>
              {reminderStatuses.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </Select>
            <Select value={priority} onChange={setPriority} label="Filter by priority">
              <option>{ALL.priority}</option>
              {priorities.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </Select>
            <Select value={dateRange} onChange={setDateRange} label="Filter by date">
              <option>{ALL.date}</option>
              <option>Today</option>
              <option>Next 7 days</option>
              <option>Overdue</option>
            </Select>
            <Select value={sort} onChange={setSort} label="Sort reminders">
              <option>Due date</option>
              <option>Priority</option>
              <option>Name</option>
            </Select>
            <IconToggle value={view} onChange={setView} options={viewOptions} label="Change view" />
          </ToolbarFilters>
        </Toolbar>
        {isPending ? (
          <ListSkeleton label="Loading reminders" rows={4} />
        ) : isError ? (
          <LoadError what="reminders" onRetry={() => void refetch()} />
        ) : visible.length === 0 ? (
          <EmptyState
            icon={reminders.length === 0 ? BellRing : Search}
            title={reminders.length === 0 ? "No reminders yet" : "No matching reminders"}
            description={
              reminders.length === 0
                ? "Create your first reminder to stay on top of important dates."
                : "Try changing your search term or selected filters."
            }
            action={
              reminders.length === 0 ? (
                <Button onClick={() => setForm("new")}>
                  <Plus size="0.9375rem" />
                  Add reminder
                </Button>
              ) : (
                <Button variant="secondary" onClick={resetFilters}>
                  Clear filters
                </Button>
              )
            }
          />
        ) : view === "calendar" ? (
          <ReminderCalendar
            reminders={visible}
            month={month}
            selectedDate={selectedDate}
            onMonthChange={(next) => {
              setMonth(next);
              setSelectedDate(null);
            }}
            onSelect={setSelectedDate}
            onOpen={setSelected}
          />
        ) : (
          <DataTable className="sm:min-w-210">
            <THead>
              <TH>Reminder</TH>
              <TH>Related item</TH>
              <TH>Category</TH>
              <TH>Due date &amp; time</TH>
              <TH>Priority</TH>
              <TH>Status</TH>
              <TH>
                <span className="sr-only">Actions</span>
              </TH>
            </THead>
            <TBody>
              {visible.map((item) => (
                <TR
                  key={item.id}
                  interactive
                  onClick={() => setSelected(item)}
                  className={cn(
                    item.status === "Overdue" && "bg-destructive-soft/40",
                    item.status === "Completed" && "opacity-70",
                  )}
                >
                  <TD primary>
                    <CellMain
                      icon={<ReminderIcon category={item.category} />}
                      title={item.title}
                      subtitle={<span className="line-clamp-1">{item.description || "No description"}</span>}
                    />
                  </TD>
                  <TD label="Related item" hideOnMobile>
                    {item.related || "—"}
                  </TD>
                  <TD label="Category" hideOnMobile>
                    <Badge>{item.category}</Badge>
                  </TD>
                  <TD label="Due date">
                    <CellStack primary={formatDate(item.dueDate)} secondary={formatTime(item.dueTime)} />
                  </TD>
                  <TD label="Priority">
                    <Badge tone={priorityTone(item.priority)}>{item.priority}</Badge>
                  </TD>
                  <TD label="Status">
                    <StatusBadge status={item.status} />
                  </TD>
                  <TD actions>
                    <ActionMenu label={`Actions for ${item.title}`} items={menuItems(item)} />
                  </TD>
                </TR>
              ))}
            </TBody>
          </DataTable>
        )}
        {view === "list" && !isPending && !isError && (
          <TableFooter shown={visible.length} total={reminders.length} noun="reminders" />
        )}
      </Card>

      {form && (
        <ReminderForm
          reminder={form === "new" ? undefined : form}
          defaultDate={view === "calendar" && selectedDate ? selectedDate : undefined}
          onClose={() => setForm(null)}
          onSaved={(_saved, created) => {
            setForm(null);
            toast.success(created ? "Reminder added successfully" : "Reminder updated");
          }}
        />
      )}
      {selected && (
        <ReminderDrawer
          reminder={selected}
          onClose={() => setSelected(null)}
          onComplete={() => complete(selected)}
          onEdit={() => edit(selected)}
          onSnooze={() => snooze(selected, 1)}
          onDelete={() => {
            setDeleting(selected);
            setSelected(null);
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={<>Delete &ldquo;{deleting.title}&rdquo;?</>}
          description="This reminder will be permanently removed. This action cannot be undone."
          confirmLabel="Delete reminder"
          cancelLabel="Keep reminder"
          onCancel={() => setDeleting(null)}
          onConfirm={confirmDelete}
        />
      )}
    </PageStack>
  );
}
