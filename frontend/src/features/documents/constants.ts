export const documentCategories = [
  "Identity",
  "Financial",
  "Property",
  "Insurance",
  "Medical",
  "Employment",
  "Other",
] as const;

export const ALL_DOCUMENTS = "All Documents";
export const categoryFilters = [ALL_DOCUMENTS, ...documentCategories] as const;

/** File types the server accepts. */
export const ACCEPTED_EXTENSIONS = [".pdf", ".png", ".jpg", ".jpeg", ".webp", ".docx", ".xlsx", ".txt", ".csv"];
export const ACCEPT_ATTRIBUTE = ACCEPTED_EXTENSIONS.join(",");
/** Mirrors the server's default limit so an oversized file is caught before it is sent. The server decides. */
export const MAX_UPLOAD_MB = 15;

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export const providerLabel = { local: "Dueless storage", s3: "Dueless storage", gdrive: "Google Drive" } as const;

/** The day a document was added, in the user's own time zone. */
export const addedOn = (createdAt: string): string =>
  new Date(createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
