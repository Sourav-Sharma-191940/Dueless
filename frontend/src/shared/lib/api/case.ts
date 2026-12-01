/**
 * The API speaks snake_case (Python convention); the frontend speaks camelCase. The HTTP
 * client converts at the boundary, so nothing else in the app deals with either form.
 */
const toCamelKey = (key: string) => key.replace(/_([a-z0-9])/g, (_, char: string) => char.toUpperCase());
const toSnakeKey = (key: string) => key.replace(/[A-Z]/g, (char) => `_${char.toLowerCase()}`);

type KeyFn = (key: string) => string;

function convertKeys(value: unknown, fn: KeyFn): unknown {
  if (Array.isArray(value)) return value.map((item) => convertKeys(item, fn));
  // Only plain objects: Dates, Files and Blobs must pass through untouched.
  if (value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [fn(key), convertKeys(item, fn)]),
    );
  }
  return value;
}

export const keysToCamel = <T = unknown>(value: unknown): T => convertKeys(value, toCamelKey) as T;
export const keysToSnake = <T = unknown>(value: unknown): T => convertKeys(value, toSnakeKey) as T;
export const snakeKey = toSnakeKey;
