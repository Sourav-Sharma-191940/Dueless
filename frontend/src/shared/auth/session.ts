"use client";

import { useSyncExternalStore } from "react";

/**
 * Client-side session store. It remembers who is signed in so the app chrome,
 * route guard and settings can read it.
 *
 * SAMPLE MODE: the user is kept in localStorage. This is not secure and exists
 * only so the UI works before the backend does. With a real backend the
 * session lives in an httpOnly cookie set by the server; only `writeSession`
 * callers (features/auth api) and this file need to change.
 */
export interface SessionUser {
  id: string;
  name: string;
  email: string;
  phone: string;
}

export type SessionState =
  | { status: "loading" }
  | { status: "anonymous" }
  | { status: "authenticated"; user: SessionUser };

const STORAGE_KEY = "pcc-session";
const LOADING: SessionState = { status: "loading" };
const ANONYMOUS: SessionState = { status: "anonymous" };

const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedState: SessionState = LOADING;

function parse(raw: string | null): SessionState {
  if (!raw) return ANONYMOUS;
  try {
    const user = JSON.parse(raw) as SessionUser;
    return user?.id ? { status: "authenticated", user } : ANONYMOUS;
  } catch {
    return ANONYMOUS;
  }
}

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/** Stable snapshot: the same object is returned until the stored value changes. */
function getSnapshot(): SessionState {
  const raw = readRaw();
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedState = parse(raw);
  }
  return cachedState;
}

function subscribe(callback: () => void): () => void {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

let leftOnPurpose = false;

/** True once, right after the user chose to sign out or delete their account. The route guard then leaves navigation to the caller. */
export function consumeLeftOnPurpose(): boolean {
  const value = leftOnPurpose;
  leftOnPurpose = false;
  return value;
}

const notify = () => listeners.forEach((listener) => listener());

export function writeSession(user: SessionUser): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
  } catch {
    // Storage unavailable (privacy mode): the session simply won't persist.
  }
  notify();
}

/** `onPurpose`: the user chose to sign out, as opposed to the session expiring. */
export function clearSession(onPurpose = false): void {
  leftOnPurpose = onPurpose;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
  notify();
}

/** Current session. `loading` on the server and during the first client render. */
export function useSession(): SessionState {
  return useSyncExternalStore(subscribe, getSnapshot, () => LOADING);
}

/** The signed-in user. Only call inside pages guarded by <AuthGate>. */
export function useCurrentUser(): SessionUser {
  const session = useSession();
  return session.status === "authenticated" ? session.user : { id: "", name: "", email: "", phone: "" };
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}
