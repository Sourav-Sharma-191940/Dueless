import { safeNextPath } from "@/shared/auth/AuthGate";

/** The `?next=` destination from the current URL, validated; "/" when absent. Call on the client only. */
export function currentNextPath(): string {
  if (typeof window === "undefined") return "/";
  return safeNextPath(new URLSearchParams(window.location.search).get("next"));
}
