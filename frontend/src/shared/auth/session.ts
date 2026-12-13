"use client";

import { useCallback } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { request } from "@/shared/lib/api/client";
import { ApiError } from "@/shared/lib/api/types";

/**
 * The signed-in user. The server is the only source of truth: the session lives in an httpOnly
 * cookie the browser cannot read, and this module asks `/auth/me` who it belongs to.
 */
export interface SessionWorkspace {
  id: string;
  name: string;
  kind: "personal" | "family";
  role: "owner" | "admin" | "member" | "viewer";
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  /** Page opened after signing in (a Settings preference), e.g. "/" or "/bills". */
  landingPage: string;
  workspaces: SessionWorkspace[];
}

export type SessionState =
  | { status: "loading" }
  | { status: "anonymous" }
  | { status: "error" }
  | { status: "authenticated"; user: SessionUser };

export const sessionKey = ["session"] as const;

/** `null` when nobody is signed in. Any other failure (server down) is thrown, not hidden. */
export async function fetchSession(): Promise<SessionUser | null> {
  try {
    return await request<SessionUser>("/auth/me", { allowUnauthenticated: true });
  } catch (error) {
    if (error instanceof ApiError && error.code === "not_authenticated") return null;
    throw error;
  }
}

export function useSession(): SessionState {
  const query = useQuery({
    queryKey: sessionKey,
    queryFn: fetchSession,
    staleTime: 5 * 60_000,
    retry: false,
    meta: { silentError: true },
  });
  if (query.isPending) return { status: "loading" };
  if (query.isError) return { status: "error" };
  return query.data ? { status: "authenticated", user: query.data } : { status: "anonymous" };
}

const EMPTY_USER: SessionUser = { id: "", name: "", email: "", phone: "", landingPage: "/", workspaces: [] };

/** The signed-in user. Only meaningful inside pages guarded by <AuthGate>. */
export function useCurrentUser(): SessionUser {
  const session = useSession();
  return session.status === "authenticated" ? session.user : EMPTY_USER;
}

/** Drop every cached query except the session, so one person's data never shows for the next. */
function forgetCachedData(queryClient: QueryClient) {
  queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== sessionKey[0] });
}

/* "I chose to leave" flag: the route guard then stays out of the way, because the code that
   signed you out (or deleted your account) sends you where it wants you to go. */
let leftOnPurpose = false;

export function consumeLeftOnPurpose(): boolean {
  const value = leftOnPurpose;
  leftOnPurpose = false;
  return value;
}

export function useSessionActions() {
  const queryClient = useQueryClient();

  /** A person just signed in or signed up. */
  const signIn = useCallback(
    (user: SessionUser) => {
      forgetCachedData(queryClient);
      queryClient.setQueryData(sessionKey, user);
    },
    [queryClient],
  );

  /** The session ended. `onPurpose` = the user asked for it (sign out, delete account). */
  const signOut = useCallback(
    (onPurpose = false) => {
      leftOnPurpose = onPurpose;
      forgetCachedData(queryClient);
      queryClient.setQueryData(sessionKey, null);
    },
    [queryClient],
  );

  /** The profile changed; keep the rest of the session as it is. */
  const updateUser = useCallback(
    (user: SessionUser) => queryClient.setQueryData(sessionKey, user),
    [queryClient],
  );

  return { signIn, signOut, updateUser };
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}
