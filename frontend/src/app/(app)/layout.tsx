import type { ReactNode } from "react";
import { AppShell } from "@/shared/layout/AppShell";
import { AuthGate } from "@/shared/auth/AuthGate";

export default function AppGroupLayout({ children }: { children: ReactNode }) {
  return (
    <AuthGate>
      <AppShell>{children}</AppShell>
    </AuthGate>
  );
}
