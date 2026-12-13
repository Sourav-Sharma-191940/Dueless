"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/shared/ui/primitives";
import { Skeleton } from "@/shared/ui/Skeleton";
import { consumeLeftOnPurpose, sessionKey, useSession } from "./session";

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

/** The server could not be reached, so we can't tell whether you're signed in. Don't guess. */
function ServerUnreachable() {
  const queryClient = useQueryClient();
  return (
    <div role="alert" className="grid min-h-dvh place-items-center bg-background p-6 text-center">
      <div className="grid max-w-sm gap-3">
        <h1 className="text-3xl">Can&rsquo;t reach the server</h1>
        <p className="text-md text-muted-foreground">
          Check your connection and try again. Your data is safe.
        </p>
        <Button onClick={() => void queryClient.invalidateQueries({ queryKey: sessionKey })}>Try again</Button>
      </div>
    </div>
  );
}

/**
 * Wrap pages that need a signed-in user. Anonymous visitors go to /login.
 *
 * This is a convenience for the UI, not security: the API refuses every request without a valid
 * session no matter what the browser shows.
 */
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

  if (session.status === "error") return <ServerUnreachable />;
  if (session.status !== "authenticated") return <FullPageLoading />;
  return <>{children}</>;
}

/** Wrap login/signup pages. Signed-in users are sent to the app instead. */
export function GuestGate({ children }: { children: ReactNode }) {
  const session = useSession();
  const router = useRouter();

  const landing = session.status === "authenticated" ? session.user.landingPage : "/";
  useEffect(() => {
    if (session.status === "authenticated") {
      // Where they were headed, else the start page they chose in Settings.
      const next = new URLSearchParams(window.location.search).get("next");
      router.replace(next ? safeNextPath(next) : safeNextPath(landing));
    }
  }, [session.status, landing, router]);

  if (session.status === "error") return <ServerUnreachable />;
  if (session.status === "loading" || session.status === "authenticated") return <FullPageLoading />;
  return <>{children}</>;
}
