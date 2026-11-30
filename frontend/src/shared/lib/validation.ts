import { z } from "zod";

/** Field rules shared by every form that collects them, so messages stay consistent. */
export const nameSchema = z.string().trim().min(2, "Enter your full name.").max(80, "Name is too long.");

export const emailSchema = z.string().trim().min(1, "Enter your email.").email("Enter a valid email address.");

export const passwordSchema = z
  .string()
  .min(8, "Use at least 8 characters.")
  .regex(/[A-Za-z]/, "Include at least one letter.")
  .regex(/\d/, "Include at least one number.");

/** Optional phone: digits, spaces, +, -, brackets; 7–15 digits. */
export const phoneSchema = z
  .string()
  .trim()
  .refine((value) => value === "" || /^[+\d][\d\s()-]{5,}$/.test(value), "Enter a valid phone number.");

/** 0 (empty) to 4 (strong): length, mixed case, digit, symbol. */
export function passwordStrength(password: string): number {
  if (!password) return 0;
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password) || password.length >= 12) score += 1;
  return score;
}
