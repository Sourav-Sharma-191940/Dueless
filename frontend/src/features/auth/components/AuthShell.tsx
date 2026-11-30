import type { ReactNode } from "react";
import { Brand } from "@/shared/layout/Nav";
import { ThemeToggle } from "@/shared/theme/ThemeToggle";
import { GuestGate } from "@/shared/auth/AuthGate";

/** Centred, sidebar-free layout for login, signup and password reset. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <GuestGate>
      <div className="flex min-h-dvh flex-col bg-background px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <header className="mx-auto flex w-full max-w-5xl items-center justify-between">
          <Brand />
          <ThemeToggle />
        </header>
        <main className="mx-auto grid w-full max-w-100 flex-1 content-center py-8">{children}</main>
      </div>
    </GuestGate>
  );
}

/** Card with a heading, used by every auth page. */
export function AuthCard({
  title,
  subtitle,
  footer,
  children,
}: {
  title: string;
  subtitle: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-4">
      <div className="rounded-xl border border-border bg-card p-5.5 shadow-card sm:p-6.5">
        <h1 className="text-4xl">{title}</h1>
        <p className="mt-1.5 mb-5 text-md text-muted-foreground">{subtitle}</p>
        {children}
      </div>
      {footer && <p className="text-center text-xs text-muted-foreground">{footer}</p>}
    </div>
  );
}
