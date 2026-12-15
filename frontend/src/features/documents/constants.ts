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

export { ACCEPTED_EXTENSIONS, ACCEPT_ATTRIBUTE, MAX_UPLOAD_MB, formatBytes } from "@/shared/lib/files";
export const providerLabel = { local: "Dueless storage", s3: "Dueless storage", gdrive: "Google Drive" } as const;

/** The day a document was added, in the user's own time zone. */
export const addedOn = (createdAt: string): string =>
  new Date(createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
