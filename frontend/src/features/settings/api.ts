import { request } from "@/shared/lib/api/client";
import type { SessionUser } from "@/shared/auth/session";
import type { ActiveSession, Settings } from "./data";

/** Settings data access: the single seam between the UI and the account endpoints. */

export const fetchSettings = () => request<Settings>("/settings");

export const updateSettings = (settings: Settings) =>
  request<Settings>("/settings", { method: "PATCH", body: settings });

export type ProfileInput = Pick<SessionUser, "name" | "email" | "phone">;

export const updateProfile = (input: ProfileInput) =>
  request<SessionUser>("/profile", { method: "PATCH", body: input });

export interface PasswordInput {
  currentPassword: string;
  newPassword: string;
}

/** Signs out every other device; this one stays signed in. */
export const changePassword = (input: PasswordInput) =>
  request<null>("/auth/password", { method: "POST", body: input });

export const fetchSessions = () => request<ActiveSession[]>("/auth/sessions");

export const revokeOtherSessions = () => request<null>("/auth/sessions", { method: "DELETE" });

/** Permanently deletes the account and its data. */
export const deleteAccount = () => request<null>("/account", { method: "DELETE" });
