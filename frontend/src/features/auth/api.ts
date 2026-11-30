import { apiUrl, isBackendConfigured, request } from "@/shared/lib/api/client";
import type { SessionUser } from "@/shared/auth/session";
import { readSampleUsers, saveSampleUser } from "@/shared/auth/sampleUsers";

/**
 * Auth data access: the single seam between the UI and the auth backend.
 *
 * SAMPLE MODE (no NEXT_PUBLIC_API_BASE_URL): there is no server, so any
 * well-formed email and password signs in. Passwords are never stored. Known
 * emails (from signup) get their saved profile; others get a name derived from
 * the email. This is for UI development only and provides no security.
 */
const titleCase = (value: string) =>
  value.replace(/[._-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

export interface LoginInput {
  email: string;
  password: string;
}

export interface SignupInput {
  name: string;
  email: string;
  password: string;
}

export async function login(input: LoginInput): Promise<SessionUser> {
  if (isBackendConfigured) return request<SessionUser>("/auth/login", { method: "POST", body: input });
  const email = input.email.trim().toLowerCase();
  const known = readSampleUsers().find((user) => user.email === email);
  return known ?? { id: `sample-${email}`, name: titleCase(email.split("@")[0]), email, phone: "" };
}

export async function signup(input: SignupInput): Promise<SessionUser> {
  if (isBackendConfigured) return request<SessionUser>("/auth/signup", { method: "POST", body: input });
  const user: SessionUser = {
    id: `sample-${Date.now()}`,
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    phone: "",
  };
  saveSampleUser(user);
  return user;
}

export async function requestPasswordReset(email: string): Promise<void> {
  if (isBackendConfigured) {
    await request<null>("/auth/forgot-password", { method: "POST", body: { email } });
  }
}

/**
 * Google sign-in. With a backend this leaves the app for Google's consent
 * screen (the server completes OAuth and sets the session cookie), so it
 * resolves to `null`. In sample mode it signs in a made-up Google user.
 */
export async function loginWithGoogle(next: string): Promise<SessionUser | null> {
  if (isBackendConfigured) {
    window.location.assign(apiUrl(`/auth/google?next=${encodeURIComponent(next)}`));
    return null;
  }
  return { id: "sample-google", name: "Google User", email: "google.user@gmail.com", phone: "" };
}

/** The code sample mode accepts. A real backend sends a random code by SMS. */
export const SAMPLE_OTP = "123456";

/** Indian mobile number in E.164 form, from the 10 digits the user typed. */
export const toE164 = (digits: string) => `+91${digits}`;

export async function requestOtp(phone: string): Promise<void> {
  if (isBackendConfigured) await request<null>("/auth/otp/request", { method: "POST", body: { phone } });
}

export interface VerifyOtpInput {
  phone: string;
  code: string;
}

/** Verifies the code and signs in, creating the account on first use. */
export async function verifyOtp(input: VerifyOtpInput): Promise<SessionUser> {
  if (isBackendConfigured) return request<SessionUser>("/auth/otp/verify", { method: "POST", body: input });
  if (input.code !== SAMPLE_OTP) throw new Error("That code is incorrect. Check it and try again.");
  const known = readSampleUsers().find((user) => user.phone === input.phone);
  if (known) return known;
  const user: SessionUser = { id: `sample-${input.phone}`, name: "Mobile User", email: "", phone: input.phone };
  saveSampleUser(user);
  return user;
}
