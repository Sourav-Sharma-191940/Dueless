import type { SessionUser } from "./session";

/**
 * SAMPLE MODE ONLY. Profiles of people who signed up in this browser, so a
 * later sign-in finds the same name and phone. Passwords are never stored.
 * Unused once a backend is configured.
 */
const KEY = "pcc-sample-users";

export function readSampleUsers(): SessionUser[] {
  try {
    return JSON.parse(window.localStorage.getItem(KEY) ?? "[]") as SessionUser[];
  } catch {
    return [];
  }
}

export function saveSampleUser(user: SessionUser, previousEmail = user.email): void {
  const others = readSampleUsers().filter((item) => item.email !== previousEmail && item.email !== user.email);
  window.localStorage.setItem(KEY, JSON.stringify([...others, user]));
}

export function removeSampleUser(email: string): void {
  const others = readSampleUsers().filter((item) => item.email !== email);
  window.localStorage.setItem(KEY, JSON.stringify(others));
}
