"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Skeleton } from "@/shared/ui/Skeleton";
import { consumeLeftOnPurpose, useSession } from "./session";

/** Only allow same-site relative paths as a post-login destination. */
export function safeNextPath(value: string | null | undefined): string {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/";
}

function FullPageLoading() {
  return (
    <div role="status" aria-label="Loading" className="grid min-h-dvh place-items-center bg-background">
      <Skeleton className="h-10 w-48" />
    </div>
  );
}

/** Wrap pages that need a signed-in user. Anonymous visitors go to /login. */
export function AuthGate({ children }: { children: ReactNode }) {
  const session = useSession();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (session.status === "anonymous") {
      // The user signed out or deleted their account: that code navigates itself.
      if (consumeLeftOnPurpose()) return;
      const next = pathname && pathname !== "/" ? `?next=${encodeURIComponent(pathname)}` : "";
      router.replace(`/login${next}`);
    }
  }, [session.status, pathname, router]);

  if (session.status !== "authenticated") return <FullPageLoading />;
  return <>{children}</>;
}

/** Wrap login/signup pages. Signed-in users are sent to the app instead. */
export function GuestGate({ children }: { children: ReactNode }) {
  const session = useSession();
  const router = useRouter();

  useEffect(() => {
    if (session.status === "authenticated") {
      const next = new URLSearchParams(window.location.search).get("next");
      router.replace(safeNextPath(next));
    }
  }, [session.status, router]);

  if (session.status === "loading" || session.status === "authenticated") return <FullPageLoading />;
  return <>{children}</>;
}
