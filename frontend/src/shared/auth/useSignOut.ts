"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { isBackendConfigured, request } from "@/shared/lib/api/client";
import { clearSession } from "./session";

/** Ends the session, drops cached user data and returns to /login. */
export function useSignOut() {
  const router = useRouter();
  const queryClient = useQueryClient();
  return useCallback(async () => {
    try {
      if (isBackendConfigured) await request<null>("/auth/logout", { method: "POST" });
    } finally {
      // Always clear locally, even if the server call failed.
      clearSession(true);
      queryClient.clear();
      router.replace("/login");
    }
  }, [queryClient, router]);
}
