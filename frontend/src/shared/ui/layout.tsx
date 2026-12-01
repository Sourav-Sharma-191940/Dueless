"use client";

import type { ReactNode } from "react";
import { Grid2X2, List, Search, type LucideIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/shared/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";
import { Button, IconTile } from "./primitives";

/**
 * Root container for every feature page: one column that may shrink below its
 * content's width (so long text can't push the page past the screen on
 * phones), with consistent vertical rhythm from the theme.
 */
export function PageStack({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-(--page-gap) *:min-w-0", className)}>
      {children}
    </div>
  );
}

/** Empty / no-results state for a card section. `compact` for small panels. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  compact = false,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center border-t border-border text-center",
        compact ? "min-h-47.5 text-subtle-foreground" : "min-h-70 p-7.5",
        className,
      )}
    >
      {compact ? (
        <Icon size="1.375rem" />
      ) : (
        <IconTile size="lg" className="mb-3">
          <Icon size="1.375rem" />
        </IconTile>
      )}
      <strong className={cn("text-foreground", compact ? "mt-2 text-sm" : "text-md")}>{title}</strong>
      {description && (
        <p
          className={cn(
            "max-w-77.5 text-subtle-foreground",
            compact ? "mt-1 text-2xs" : "mt-1.25 mb-3.5 text-xs leading-4",
          )}
        >
          {description}
        </p>
      )}
      {action}
    </div>
  );
}

/** Search box used in feature toolbars. */
export function SearchInput({
  value,
  onChange,
  placeholder,
  label,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  /** Accessible name; defaults to the placeholder. */
  label?: string;
  className?: string;
}) {
  return (
    <label
      className={cn(
        "flex h-9 items-center gap-2 rounded-sm border border-border bg-muted px-2.5 text-subtle-foreground transition focus-within:border-primary-accent focus-within:bg-card focus-within:ring-3 focus-within:ring-ring",
        className,
      )}
    >
      <Search size="1rem" className="shrink-0" />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={label ?? placeholder}
        className="w-full min-w-0 bg-transparent text-xs text-foreground outline-none placeholder:text-subtle-foreground [&::-webkit-search-cancel-button]:hidden"
      />
    </label>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  icon: LucideIcon;
  /** Accessible name for the icon-only segment. */
  label: string;
}

/** Icon-only segmented switch (list/grid, list/calendar, ...). */
export function IconToggle<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (value: T) => void;
  options: readonly SegmentOption<T>[];
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex h-8.5 rounded-sm border border-border bg-muted p-0.75">
      {options.map(({ value: option, icon: Icon, label: text }) => (
        <button
          key={option}
          type="button"
          aria-label={text}
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={cn(
            "grid w-7.25 place-items-center rounded-xs text-subtle-foreground transition",
            value === option && "bg-card text-primary shadow-card",
          )}
        >
          <Icon size="0.875rem" />
        </button>
      ))}
    </div>
  );
}

export type ViewMode = "list" | "grid";

const viewOptions: SegmentOption<ViewMode>[] = [
  { value: "list", icon: List, label: "List view" },
  { value: "grid", icon: Grid2X2, label: "Grid view" },
];

/** List / grid view switch. */
export function ViewToggle({
  value,
  onChange,
  label = "Change view",
}: {
  value: ViewMode;
  onChange: (value: ViewMode) => void;
  label?: string;
}) {
  return <IconToggle value={value} onChange={onChange} options={viewOptions} label={label} />;
}

/** Labelled two-or-more way switch inside a form (e.g. Expense / Income). */
export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: readonly { value: T; icon?: LucideIcon; label?: string }[];
  label: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("grid auto-cols-fr grid-flow-col gap-1 rounded-md bg-secondary p-1", className)}
    >
      {options.map(({ value: option, icon: Icon, label: text }) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={cn(
            "flex h-8.5 items-center justify-center gap-1.5 rounded-sm text-xs font-semibold text-muted-foreground transition",
            value === option && "bg-card text-primary-strong shadow-card",
          )}
        >
          {Icon && <Icon size="0.9375rem" />}
          {text ?? option}
        </button>
      ))}
    </div>
  );
}

/**
 * Clickable card/row surface rendered as a real <button> (keyboard and screen
 * reader friendly). `surface="muted"` is the tinted variant used in side panels.
 */
export const cardButtonVariants = cva(
  "min-w-0 cursor-pointer rounded-md border border-border text-left transition duration-150 hover:border-primary-muted focus-visible:border-primary-accent focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none",
  {
    variants: {
      surface: {
        card: "bg-card hover:-translate-y-px hover:shadow-raised",
        muted: "bg-muted hover:bg-card",
        accent: "bg-card hover:bg-primary-soft",
      },
    },
    defaultVariants: { surface: "card" },
  },
);

export function CardButton({
  surface,
  className,
  type = "button",
  ...props
}: ComponentProps<"button"> & VariantProps<typeof cardButtonVariants>) {
  return <button type={type} className={cn(cardButtonVariants({ surface }), className)} {...props} />;
}

/** Toolbar row inside a list card: search on the left, filters on the right (stacked on phones). */
export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 px-3 pb-3 sm:px-4 lg:flex-row lg:items-center lg:justify-between",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Filter controls inside <Toolbar>: two columns on phones, a wrapping row from tablets. */
export function ToolbarFilters({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:items-center lg:justify-end", className)}>
      {children}
    </div>
  );
}

/** Label above a value, e.g. "Billing  ₹499 / month". */
export function Metric({
  label,
  value,
  className,
}: {
  label: string;
  value: ReactNode;
  className?: string;
}) {
  return (
    <span className={cn("flex min-w-0 flex-col gap-0.75", className)}>
      <small className="text-3xs text-subtle-foreground">{label}</small>
      <strong className="text-xs font-bold text-foreground">{value}</strong>
    </span>
  );
}

/** Small label/value box, e.g. "Monthly EMI ₹28,450". */
export function InfoTile({
  label,
  value,
  className,
}: {
  label: string;
  value: ReactNode;
  className?: string;
}) {
  return (
    <span className={cn("flex flex-col gap-1.25 rounded-md border border-border bg-muted px-3 py-2.75", className)}>
      <small className="text-3xs text-subtle-foreground">{label}</small>
      <strong className="text-sm">{value}</strong>
    </span>
  );
}

/** Single-choice filter chips, e.g. "All · Upcoming · Paid". Scrolls sideways on phones. */
export function FilterChips<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("flex max-w-full gap-1 overflow-x-auto [scrollbar-width:none]", className)}
    >
      {options.map((option) => (
        <button
          type="button"
          key={option}
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={cn(
            "h-8 shrink-0 rounded-sm px-2.75 text-xs font-semibold whitespace-nowrap text-muted-foreground transition hover:text-foreground",
            value === option && "bg-primary-soft text-primary-strong hover:text-primary-strong",
          )}
        >
          {option}
        </button>
      ))}
    </div>
  );
}

/**
 * "Showing x of y" row with a pager, at the bottom of a list card. Pass `page`, `totalPages` and
 * `onPageChange` for a list the server pages; without them the pager is a static "page 1".
 */
export function TableFooter({
  shown,
  total,
  noun,
  compact = false,
  page = 1,
  totalPages = 1,
  onPageChange,
}: {
  shown: number;
  total: number;
  noun: string;
  /** Tighter row for use inside modals. */
  compact?: boolean;
  page?: number;
  totalPages?: number;
  onPageChange?: (page: number) => void;
}) {
  const go = (next: number) => onPageChange?.(Math.min(Math.max(next, 1), totalPages));
  return (
    <div
      className={cn(
        "flex items-center justify-between border-t border-border text-subtle-foreground",
        compact ? "min-h-10.75 px-3 text-3xs" : "min-h-11.25 px-4 text-2xs",
      )}
    >
      <span>
        Showing {shown} of {total} {noun}
      </span>
      <div className="flex items-center gap-2">
        <Button variant="text" disabled={!onPageChange || page <= 1} onClick={() => go(page - 1)}>
          Previous
        </Button>
        <span
          aria-label={`Page ${page} of ${totalPages}`}
          className={cn(
            "grid place-items-center rounded-xs bg-primary-soft px-1.5 font-semibold text-primary-strong",
            compact ? "h-5.75 min-w-5.75" : "h-6 min-w-6",
          )}
        >
          {page}
        </span>
        <Button variant="text" disabled={!onPageChange || page >= totalPages} onClick={() => go(page + 1)}>
          Next
        </Button>
      </div>
    </div>
  );
}
