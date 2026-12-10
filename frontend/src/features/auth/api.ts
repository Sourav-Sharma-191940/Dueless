import { request } from "@/shared/lib/api/client";
import type { SessionUser } from "@/shared/auth/session";

/** Auth data access: the single seam between the UI and the auth endpoints. */

export interface LoginInput {
  email: string;
  password: string;
}

export interface SignupInput {
  name: string;
  email: string;
  /** Optional; "" when not given. The server stores it as +<country code><number>. */
  phone: string;
  password: string;
}

export const login = (input: LoginInput) =>
  request<SessionUser>("/auth/login", { method: "POST", body: input });

export const signup = (input: SignupInput) =>
  request<SessionUser>("/auth/signup", { method: "POST", body: input });
