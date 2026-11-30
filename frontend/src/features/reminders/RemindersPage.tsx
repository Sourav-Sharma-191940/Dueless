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
import { Skeleton } from "@/shared/ui/Skeleton";
import { StatCard, StatGrid } from "@/shared/ui/StatCard";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import { ActionMenu, type ActionMenuItem } from "@/shared/ui/ActionMenu";
import { CellMain, CellStack, DataTable, TBody, TD, TH, THead, TR } from "@/shared/ui/table";
import { ConfirmDialog } from "@/shared/ui/ConfirmDialog";
import { toast } from "@/shared/ui/toast";
import { exportCsv } from "@/shared/lib/export-csv";
import { formatDate } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import {
  REMINDERS_TODAY,
  formatTime,
  priorities,
  reminderCategories,
  reminderDays,
  reminderStatuses,
  type Reminder,
  type ReminderStatus,
} from "./data";
import {
  useCreateReminder,
  useDeleteReminder,
  useReminders,
  useSetReminderStatus,
  useUpdateReminder,
} from "./hooks";
import type { NewReminder } from "./api";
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

export function RemindersPage() {
  const { data: reminders = [], isLoading } = useReminders();
  const createReminder = useCreateReminder();
  const updateReminder = useUpdateReminder();
  const setStatusMutation = useSetReminderStatus();
  const deleteReminder = useDeleteReminder();

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>(ALL.category);
  const [status, setStatus] = useState<string>(ALL.status);
  const [priority, setPriority] = useState<string>(ALL.priority);
  const [dateRange, setDateRange] = useState<string>(ALL.date);
  const [sort, setSort] = useState("Due date");
  const [view, setView] = useState<ReminderView>("list");
  const [month, setMonth] = useState(REMINDERS_TODAY.slice(0, 7));
  const [selectedDate, setSelectedDate] = useState<string | null>(REMINDERS_TODAY);
  const [form, setForm] = useState<FormState>(null);
  const [selected, setSelected] = useState<Reminder | null>(null);
  const [deleting, setDeleting] = useState<Reminder | null>(null);

  const visible = useMemo(() => {
    const needle = query.toLowerCase();
    const filtered = reminders.filter((item) => {
      const days = reminderDays(item);
      return (
        `${item.title} ${item.related} ${item.category}`.toLowerCase().includes(needle) &&
        (category === ALL.category || item.category === category) &&
        (status === ALL.status || item.status === status) &&
        (priority === ALL.priority || item.priority === priority) &&
        (dateRange === ALL.date ||
          (dateRange === "Today" && days === 0) ||
          (dateRange === "Next 7 days" && days >= 0 && days <= 7) ||
          (dateRange === "Overdue" && item.status === "Overdue"))
      );
    });
    if (sort === "Priority")
      return [...filtered].sort((a, b) => priorities.indexOf(a.priority) - priorities.indexOf(b.priority));
    if (sort === "Name") return [...filtered].sort((a, b) => a.title.localeCompare(b.title));
    return [...filtered].sort((a, b) => a.dueISO.localeCompare(b.dueISO));
  }, [reminders, query, category, status, priority, dateRange, sort]);

  const count = (value: ReminderStatus) => reminders.filter((item) => item.status === value).length;
  const plural = (n: number) => `${n} ${n === 1 ? "reminder" : "reminders"}`;

  const saveReminder = (input: NewReminder) => {
    if (form && form !== "new") {
      updateReminder.mutate({ ...form, ...input });
      toast.success("Reminder updated");
    } else {
      createReminder.mutate(input);
      toast.success("Reminder added successfully");
    }
    setForm(null);
    setSelected(null);
  };

  const changeStatus = (reminder: Reminder, next: ReminderStatus) => {
    setStatusMutation.mutate({ reminder, status: next });
    setSelected(null);
    toast.success(next === "Completed" ? "Reminder marked as completed" : "Reminder snoozed");
  };

  const duplicateReminder = (reminder: Reminder) => {
    createReminder.mutate({
      title: `${reminder.title} copy`,
      description: reminder.description,
      related: reminder.related,
      category: reminder.category,
      dueISO: reminder.dueISO,
      time: reminder.time,
      priority: reminder.priority,
      repeat: reminder.repeat,
      notification: reminder.notification,
      enabled: reminder.enabled,
      notes: reminder.notes,
    });
    toast.success("Reminder duplicated");
  };

  const confirmDelete = () => {
    if (deleting) deleteReminder.mutate(deleting.id);
    setDeleting(null);
    setSelected(null);
    toast.success("Reminder deleted");
  };

  const editReminder = (reminder: Reminder) => {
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
        formatDate(item.dueISO),
        formatTime(item.time),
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
    { label: "Edit reminder", icon: Pencil, onSelect: () => editReminder(item) },
    ...(item.status === "Completed"
      ? []
      : [
          { label: "Mark completed", icon: Check, onSelect: () => changeStatus(item, "Completed") },
          { label: "Snooze", icon: Clock3, onSelect: () => changeStatus(item, "Snoozed") },
        ]),
    { label: "Duplicate", icon: Copy, onSelect: () => duplicateReminder(item) },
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
        <StatCard icon={BellRing} label="Due today" value={plural(count("Due today"))} detail="Require attention today" tone="amber" />
        <StatCard icon={CalendarClock} label="Upcoming" value={plural(count("Upcoming"))} detail="Due within the next 7 days" tone="indigo" />
        <StatCard icon={CircleAlert} label="Overdue" value={plural(count("Overdue"))} detail="Need attention" tone="rose" />
        <StatCard icon={CalendarCheck} label="Completed" value={plural(count("Completed"))} detail="Marked as done" tone="emerald" />
      </StatGrid>
      <Card>
        <CardHeader
          title="My reminders"
          subtitle="Keep important payments, renewals, and tasks on schedule."
          action={
            <Badge shape="pill" tone="indigo">
              {reminders.filter((item) => item.status !== "Completed").length} active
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
        {isLoading ? (
          <div role="status" aria-label="Loading reminders" className="grid gap-3 border-t border-border p-4">
            {[0, 1, 2, 3].map((row) => (
              <div key={row} className="flex items-center gap-3">
                <Skeleton className="size-7.25 shrink-0" />
                <span className="grid flex-1 gap-1.5">
                  <Skeleton className="h-3 w-1/3" />
                  <Skeleton className="h-2.5 w-1/2" />
                </span>
                <Skeleton className="h-5 w-16" />
              </div>
            ))}
          </div>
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
                      subtitle={<span className="line-clamp-1">{item.description}</span>}
                    />
                  </TD>
                  <TD label="Related item" hideOnMobile>
                    {item.related}
                  </TD>
                  <TD label="Category" hideOnMobile>
                    <Badge>{item.category}</Badge>
                  </TD>
                  <TD label="Due date">
                    <CellStack primary={formatDate(item.dueISO)} secondary={formatTime(item.time)} />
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
        {view === "list" && !isLoading && (
          <TableFooter shown={visible.length} total={reminders.length} noun="reminders" />
        )}
      </Card>
      {form && (
        <ReminderForm
          reminder={form === "new" ? undefined : form}
          defaultDate={view === "calendar" && selectedDate ? selectedDate : undefined}
          onClose={() => setForm(null)}
          onSave={saveReminder}
        />
      )}
      {selected && (
        <ReminderDrawer
          reminder={selected}
          onClose={() => setSelected(null)}
          onComplete={() => changeStatus(selected, "Completed")}
          onEdit={() => editReminder(selected)}
          onSnooze={() => changeStatus(selected, "Snoozed")}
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
