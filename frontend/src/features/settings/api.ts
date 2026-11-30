import { isBackendConfigured, request } from "@/shared/lib/api/client";
import { removeSampleUser, saveSampleUser } from "@/shared/auth/sampleUsers";
import type { SessionUser } from "@/shared/auth/session";
import { defaultSettings, sessionFixtures, type ActiveSession, type Settings } from "./data";

/**
 * Settings data access: the single seam between the UI and the data source.
 * Sample mode keeps settings in localStorage so they survive a reload; with a
 * backend they come from `/settings`, `/profile` and `/auth/*`.
 */
const SETTINGS_KEY = "pcc-settings";

function readStoredSettings(): Settings {
  try {
    const stored = JSON.parse(window.localStorage.getItem(SETTINGS_KEY) ?? "null") as Partial<Settings> | null;
    return {
      preferences: { ...defaultSettings.preferences, ...stored?.preferences },
      notifications: { ...defaultSettings.notifications, ...stored?.notifications },
    };
  } catch {
    return defaultSettings;
  }
}

export async function fetchSettings(): Promise<Settings> {
  if (isBackendConfigured) return request<Settings>("/settings");
  return readStoredSettings();
}

export async function updateSettings(settings: Settings): Promise<Settings> {
  if (isBackendConfigured) return request<Settings>("/settings", { method: "PATCH", body: settings });
  window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  return settings;
}

export type ProfileInput = Pick<SessionUser, "name" | "email" | "phone">;

export async function updateProfile(current: SessionUser, input: ProfileInput): Promise<SessionUser> {
  if (isBackendConfigured) return request<SessionUser>("/profile", { method: "PATCH", body: input });
  const user = { ...current, ...input, email: input.email.trim().toLowerCase() };
  saveSampleUser(user, current.email);
  return user;
}

export interface PasswordInput {
  currentPassword: string;
  newPassword: string;
}

/** Sample mode has no passwords to check, so this only simulates success. */
export async function changePassword(input: PasswordInput): Promise<void> {
  if (isBackendConfigured) await request<null>("/auth/password", { method: "POST", body: input });
}

export async function fetchSessions(): Promise<ActiveSession[]> {
  if (isBackendConfigured) return request<ActiveSession[]>("/auth/sessions");
  return sessionFixtures;
}

export async function revokeOtherSessions(): Promise<void> {
  if (isBackendConfigured) await request<null>("/auth/sessions", { method: "DELETE" });
}

export async function deleteAccount(user: SessionUser): Promise<void> {
  if (isBackendConfigured) {
    await request<null>("/account", { method: "DELETE" });
    return;
  }
  removeSampleUser(user.email);
  window.localStorage.removeItem(SETTINGS_KEY);
}
