/** File types the server accepts for documents. */
export const ACCEPTED_EXTENSIONS = [
  ".pdf",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".docx",
  ".xlsx",
  ".txt",
  ".csv",
];
export const ACCEPT_ATTRIBUTE = ACCEPTED_EXTENSIONS.join(",");
/** Mirrors the server's default limit so an oversized file is caught before it is sent. The server decides. */
export const MAX_UPLOAD_MB = 15;

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/** A problem with a chosen file that can be seen before anything is sent, or null. */
export function fileProblem(file: File): string | null {
  const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
  if (!ACCEPTED_EXTENSIONS.includes(extension)) {
    return `${file.name}: this file type is not supported. Use ${ACCEPTED_EXTENSIONS.map((e) => e.slice(1).toUpperCase()).join(", ")}.`;
  }
  if (file.size === 0) return `${file.name}: the file is empty.`;
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024)
    return `${file.name}: larger than ${MAX_UPLOAD_MB} MB.`;
  return null;
}
