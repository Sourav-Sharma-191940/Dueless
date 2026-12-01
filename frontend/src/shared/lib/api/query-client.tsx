"use client";

import { useEffect, useState, type ReactNode } from "react";
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "@/shared/ui/toast";
import { sessionKey } from "@/shared/auth/session";
import { setUnauthenticatedHandler } from "./client";
import { ApiError } from "./types";

/**
 * Per-request opt-out: `useQuery({ ..., meta: { silentError: true } })` when a
 * screen shows its own error UI and doesn't want the global toast.
 */
declare module "@tanstack/react-query" {
  interface Register {
    queryMeta: { silentError?: boolean };
    mutationMeta: { silentError?: boolean };
  }
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "Something went wrong. Please try again.";
}

/** A request that failed only because the session ended already sends you to /login. */
const isSessionError = (error: unknown) => error instanceof ApiError && error.code === "not_authenticated";

/**
 * App-wide TanStack Query provider. One client per browser session, created
 * lazily so it is not shared across server renders. Every failed query or
 * mutation shows an error toast automatically, so pages don't need to.
 */
export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        queryCache: new QueryCache({
          onError: (error, query) => {
            if (query.meta?.silentError || isSessionError(error)) return;
            // Background refetch failures of data already on screen stay quiet.
            if (query.state.data !== undefined) return;
            toast.error("Couldn't load data", {
              description: errorMessage(error),
              id: `query:${query.queryHash}`,
            });
          },
        }),
        mutationCache: new MutationCache({
          onError: (error, _variables, _context, mutation) => {
            if (mutation.meta?.silentError || isSessionError(error)) return;
            toast.error("Couldn't save changes", { description: errorMessage(error) });
          },
        }),
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            // Retrying a request that was refused (bad input, no permission, not found) never helps.
            retry: (failureCount, error) =>
              failureCount < 1 && !(error instanceof ApiError && error.status && error.status < 500),
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  // When any request finds the session gone, mark the user signed out: the route guard sends them to /login.
  useEffect(() => {
    setUnauthenticatedHandler(() => client.setQueryData(sessionKey, null));
    return () => setUnauthenticatedHandler(null);
  }, [client]);

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
