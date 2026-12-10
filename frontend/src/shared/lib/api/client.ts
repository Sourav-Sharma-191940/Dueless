import { keysToCamel, keysToSnake, snakeKey } from "./case";
import { ApiError, type ApiEnvelope, type ResponseMeta } from "./types";

const BASE_URL = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "").replace(/\/$/, "");

/**
 * LEGACY, removed once the last feature that still uses sample data is wired to the API.
 * Always false: features not yet connected keep returning their built-in sample data, so the
 * app stays usable while they are migrated one at a time.
 */
export const isBackendConfigured = false;

/** Full address of an API path, for links the browser opens itself (a document download). */
export const apiUrl = (path: string) => `${BASE_URL}${path}`;

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  /** A file upload (multipart). Sent as is, so the browser sets the form boundary itself. */
  formData?: FormData;
  /** Query-string values. Keys are camelCase and sent as snake_case; `undefined` is skipped. */
  searchParams?: Record<string, string | number | boolean | undefined>;
  signal?: AbortSignal;
  /** Don't treat a 401 as "the session ended" (used by the call that *asks* whether you are signed in). */
  allowUnauthenticated?: boolean;
}

const UNSAFE_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

/* ── Session-expiry hook ──────────────────────────────────────────────────── */

let onUnauthenticated: (() => void) | null = null;

/** Called once by the app shell. Fired when a request fails because the session is gone. */
export function setUnauthenticatedHandler(handler: (() => void) | null) {
  onUnauthenticated = handler;
}

/* ── Active workspace ─────────────────────────────────────────────────────── */

let activeWorkspaceId: string | null = null;

/** Which workspace requests act on. `null` means the signed-in user's Personal workspace. */
export function setActiveWorkspace(id: string | null) {
  activeWorkspaceId = id;
}

/* ── CSRF ─────────────────────────────────────────────────────────────────── */

let csrfToken: string | null = null;
let csrfInFlight: Promise<string> | null = null;

function ensureCsrfToken(): Promise<string> {
  if (csrfToken) return Promise.resolve(csrfToken);
  // Share one request between callers that need a token at the same moment.
  csrfInFlight ??= (async () => {
    try {
      const { data } = await send<{ csrfToken: string }>("/auth/csrf", { method: "GET" }, { csrf: false });
      csrfToken = data.csrfToken;
      return csrfToken;
    } finally {
      csrfInFlight = null;
    }
  })();
  return csrfInFlight;
}

/* ── Core ─────────────────────────────────────────────────────────────────── */

function buildUrl(path: string, searchParams?: RequestOptions["searchParams"]): string {
  if (!BASE_URL) {
    throw new ApiError(
      "The API address is not configured. Set NEXT_PUBLIC_API_BASE_URL and rebuild.",
      "config_error",
    );
  }
  const url = new URL(`${BASE_URL}${path}`);
  for (const [key, value] of Object.entries(searchParams ?? {})) {
    if (value !== undefined && value !== "") url.searchParams.set(snakeKey(key), String(value));
  }
  return url.toString();
}

async function send<T>(
  path: string,
  options: RequestOptions,
  { csrf }: { csrf: boolean },
): Promise<{ data: T; meta: ResponseMeta | null }> {
  const { method = "GET", body, formData, searchParams, signal } = options;

  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (activeWorkspaceId) headers["X-Workspace-Id"] = activeWorkspaceId;
  if (csrf && UNSAFE_METHODS.has(method)) headers["X-CSRFToken"] = await ensureCsrfToken();

  let response: Response;
  try {
    response = await fetch(buildUrl(path, searchParams), {
      method,
      headers,
      credentials: "include",
      body: formData ?? (body === undefined ? undefined : JSON.stringify(keysToSnake(body))),
      signal,
    });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError("Can't reach the server. Check your connection.", "network_error");
  }

  let payload: ApiEnvelope<T>;
  try {
    payload = keysToCamel<ApiEnvelope<T>>(await response.json());
  } catch {
    throw new ApiError("The server sent an unexpected response.", "invalid_response", undefined, response.status);
  }

  if (!payload.success) {
    const { code, message, details } = payload.error;
    throw new ApiError(message, code, details, response.status);
  }

  // Django rotates the CSRF token whenever the session changes, so drop ours.
  if (UNSAFE_METHODS.has(method) && path.startsWith("/auth/")) csrfToken = null;

  return { data: payload.data, meta: payload.meta };
}

/**
 * Typed request against the API. Returns the envelope's `data` (use `requestWithMeta` when you
 * also need `meta`, e.g. pagination). Throws `ApiError` on any failure.
 */
export async function requestWithMeta<T>(
  path: string,
  options: RequestOptions = {},
): Promise<{ data: T; meta: ResponseMeta | null }> {
  try {
    try {
      return await send<T>(path, options, { csrf: true });
    } catch (error) {
      // The token can go stale (e.g. the session changed in another tab): fetch a fresh one, once.
      if (error instanceof ApiError && error.code === "csrf_failed") {
        csrfToken = null;
        return await send<T>(path, options, { csrf: true });
      }
      throw error;
    }
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.code === "not_authenticated" &&
      !options.allowUnauthenticated
    ) {
      onUnauthenticated?.();
    }
    throw error;
  }
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return (await requestWithMeta<T>(path, options)).data;
}

const ALL_PAGES_SIZE = 100;
const ALL_PAGES_LIMIT = 50; // 5,000 rows; a guard against an endless loop, not a real ceiling

/**
 * Every row of a list endpoint, following the pagination. For collections that stay small per
 * workspace (loans, bills, ...). Large ones (transactions) are paged on screen instead.
 */
export async function requestAll<T>(
  path: string,
  searchParams: RequestOptions["searchParams"] = {},
): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1; page <= ALL_PAGES_LIMIT; page += 1) {
    const { data, meta } = await requestWithMeta<T[]>(path, {
      searchParams: { ...searchParams, page, pageSize: ALL_PAGES_SIZE },
    });
    rows.push(...data);
    if (!meta?.pagination || page >= meta.pagination.totalPages) break;
  }
  return rows;
}

/**
 * Send a file straight to the storage provider (an S3 presigned link). Unlike every other call
 * this goes to another origin, so it carries no cookies, CSRF token or Dueless headers.
 */
export async function uploadDirect(
  url: string,
  method: string,
  file: Blob,
  headers: Record<string, string>,
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(url, { method, headers, body: file });
  } catch {
    throw new ApiError("Can't reach the storage service. Check your connection.", "network_error");
  }
  if (!response.ok) {
    throw new ApiError("The storage service refused the file. Please try again.", "upload_failed", undefined, response.status);
  }
}
