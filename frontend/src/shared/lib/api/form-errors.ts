import type { FieldPath, FieldValues, UseFormSetError } from "react-hook-form";
import { ApiError } from "./types";

/**
 * Show an API failure on a form: field-level messages from a validation error go under their
 * fields, everything else becomes the form-level (`root`) message.
 */
export function applyApiError<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fields: readonly FieldPath<T>[],
  fallback = "Something went wrong. Please try again.",
) {
  if (error instanceof ApiError && error.details) {
    let placed = false;
    for (const field of fields) {
      const message = error.details[field]?.[0];
      if (message) {
        setError(field, { message });
        placed = true;
      }
    }
    if (placed) return;
  }
  setError("root", { message: error instanceof Error && error.message ? error.message : fallback });
}
