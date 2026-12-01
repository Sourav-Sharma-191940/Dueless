/**
 * Standard API response envelope, as the backend sends it (after the client converts
 * snake_case keys to camelCase):
 *   success -> { success: true, data, meta }
 *   error   -> { success: false, error }
 */
export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ResponseMeta {
  pagination?: PaginationMeta;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta: ResponseMeta | null;
}

export interface ApiErrorBody {
  success: false;
  error: {
    code: string;
    message: string;
    details?: Record<string, string[]>;
  };
}

export type ApiEnvelope<T> = ApiSuccess<T> | ApiErrorBody;

/** Thrown by the client when the backend returns an error envelope or a transport failure. */
export class ApiError extends Error {
  code: string;
  details?: Record<string, string[]>;
  status?: number;

  constructor(message: string, code = "unknown_error", details?: Record<string, string[]>, status?: number) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.details = details;
    this.status = status;
  }
}
