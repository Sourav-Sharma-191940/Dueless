"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Bell, Clock3, FileText, LogOut, Plus, Search, Settings } from "lucide-react";
import { navItems, settingsNav } from "@/shared/config/nav";
import { initialsOf, useCurrentUser } from "@/shared/auth/session";
import { useSignOut } from "@/shared/auth/useSignOut";
import { Badge, Button, IconTile } from "@/shared/ui/primitives";
import { ThemeToggle } from "@/shared/theme/ThemeToggle";
import { Avatar } from "./Nav";
import { MobileNav } from "./MobileNav";
import { QuickAddModal } from "./QuickAddModal";

function usePageTitle(pathname: string): string {
  if (pathname === settingsNav.href) return settingsNav.label;
  const match = navItems
    .filter((item) => item.href !== "/")
    .find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
  return match?.label ?? "Dashboard";
}

const notifications = [
  { icon: Clock3, tone: "amber", title: "Electricity bill due soon", meta: "Due in 3 days · ₹2,840" },
  { icon: FileText, tone: "rose", title: "Passport renewal", meta: "Expires in 32 days" },
] as const;

export function Topbar() {
  const title = usePageTitle(usePathname());
  const user = useCurrentUser();
  const signOut = useSignOut();
  const [query, setQuery] = useState("");
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-(--z-topbar) flex h-(--topbar-height) items-center justify-between gap-3 border-b border-border bg-card/92 px-3.5 backdrop-blur-md sm:px-8">
        <div className="flex min-w-0 items-center gap-2.5">
          <MobileNav />
          <div className="truncate text-xl font-bold tracking-tight sm:text-2xl">{title}</div>
        </div>
        <div className="flex items-center gap-1.75 sm:gap-2.5">
          <label className="hidden h-9.5 w-55 items-center gap-2 rounded-md border border-border bg-muted px-2.5 text-subtle-foreground transition focus-within:border-primary-accent focus-within:bg-card focus-within:ring-3 focus-within:ring-ring sm:flex lg:w-70">
            <Search size="1.0625rem" className="shrink-0" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search anything..."
              aria-label="Global search"
              className="w-full min-w-0 bg-transparent text-md text-foreground outline-none placeholder:text-subtle-foreground [&::-webkit-search-cancel-button]:hidden"
            />
            <kbd className="rounded-xs border border-border bg-card px-1.25 py-0.5 text-xs whitespace-nowrap">⌘ K</kbd>
          </label>

          <ThemeToggle />

          <DropdownMenu.Root modal={false}>
            <DropdownMenu.Trigger asChild>
              <Button variant="icon" ariaLabel="Notifications">
                <Bell size="1.1875rem" />
                <span aria-hidden className="absolute top-2 right-2 size-1.5 rounded-full border border-card bg-destructive" />
              </Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={8}
                collisionPadding={8}
                className="z-(--z-dropdown) w-80 max-w-[calc(100vw-1rem)] rounded-lg border border-border bg-popover p-2 text-popover-foreground shadow-menu data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
              >
                <div className="flex items-center justify-between px-2.5 pt-2.25 pb-3 text-base font-bold">
                  Notifications <Badge tone="indigo">3 new</Badge>
                </div>
                {notifications.map(({ icon: Icon, tone, title: itemTitle, meta }) => (
                  <DropdownMenu.Item
                    key={itemTitle}
                    className="flex cursor-pointer items-center gap-2.5 rounded-xs border-t border-border p-2.5 outline-none data-highlighted:bg-accent"
                  >
                    <IconTile tone={tone}>
                      <Icon size="1.0625rem" />
                    </IconTile>
                    <span className="flex flex-col gap-0.75">
                      <strong className="text-sm">{itemTitle}</strong>
                      <small className="text-xs text-muted-foreground">{meta}</small>
                    </span>
                  </DropdownMenu.Item>
                ))}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>

          <Button onClick={() => setQuickAddOpen(true)} aria-label="Quick add" className="max-sm:size-11 max-sm:px-0">
            <Plus size="1.0625rem" />
            <span className="max-sm:sr-only">Quick add</span>
          </Button>
          <DropdownMenu.Root modal={false}>
            <DropdownMenu.Trigger
              aria-label="Account menu"
              className="hidden rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring sm:block"
            >
              <Avatar initials={initialsOf(user.name)} />
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={8}
                collisionPadding={8}
                className="z-(--z-dropdown) w-60 rounded-lg border border-border bg-popover p-1.5 text-popover-foreground shadow-menu data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
              >
                <div className="flex flex-col gap-0.5 px-2.5 py-2">
                  <strong className="truncate text-sm">{user.name}</strong>
                  <small className="truncate text-xs text-subtle-foreground">{user.email}</small>
                </div>
                <DropdownMenu.Separator className="my-1 h-px bg-border" />
                <DropdownMenu.Item asChild>
                  <Link
                    href={settingsNav.href}
                    className="flex h-8.5 cursor-pointer items-center gap-2 rounded-xs px-2.5 text-xs text-muted-foreground outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                  >
                    <Settings size="0.9375rem" />
                    Settings
                  </Link>
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onSelect={() => void signOut()}
                  className="flex h-8.5 cursor-pointer items-center gap-2 rounded-xs px-2.5 text-xs text-destructive outline-none data-highlighted:bg-accent"
                >
                  <LogOut size="0.9375rem" />
                  Sign out
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </header>
      {quickAddOpen && <QuickAddModal onClose={() => setQuickAddOpen(false)} />}
    </>
  );
}
