"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { request } from "@/shared/lib/api/client";
import { useSessionActions } from "./session";

/** Ends the session on the server, forgets cached data, and returns to /login. */
export function useSignOut() {
  const router = useRouter();
  const { signOut } = useSessionActions();
  return useCallback(async () => {
    try {
      await request<null>("/auth/logout", { method: "POST" });
    } catch {
      // Already signed out, or the server is unreachable. Either way, leave on this device.
    } finally {
      signOut(true);
      router.replace("/login");
    }
  }, [router, signOut]);
}
