import { apiUrl, request, requestAll, uploadDirect } from "@/shared/lib/api/client";
import type {
  DocumentFilters,
  DocumentInput,
  DocumentRecord,
  DocumentSummary,
  StorageSettings,
  UploadInstruction,
} from "./types";

/** Documents data access: the single seam between the UI and the `/documents` and `/storage` endpoints. */

export const fetchDocuments = (filters: DocumentFilters = {}) =>
  requestAll<DocumentRecord>("/documents", { ...filters });

export const fetchDocumentSummary = () => request<DocumentSummary>("/documents/summary");

export const fetchExpiringDocuments = () => request<DocumentRecord[]>("/documents/expiring");

export const updateDocument = (id: string, input: Partial<DocumentInput>) =>
  request<DocumentRecord>(`/documents/${id}`, { method: "PATCH", body: input });

export const deleteDocument = (id: string) => request<null>(`/documents/${id}`, { method: "DELETE" });

/** Address that opens or downloads the file. A page link, not a fetch: the browser handles it. */
export const documentFileUrl = (id: string, inline = false) =>
  apiUrl(`/documents/${id}/content${inline ? "?disposition=inline" : ""}`);

type Started = DocumentRecord & { upload: UploadInstruction };

/**
 * Upload a document in three steps: register it (the server picks where the file goes and says how
 * to send it), send the file, then confirm. If sending fails the unfinished record is removed, so
 * a failed upload leaves nothing behind.
 */
export async function uploadDocument(
  input: DocumentInput & { filename: string; sizeBytes: number },
  file: File,
): Promise<DocumentRecord> {
  const { upload, ...started } = await request<Started>("/documents", { method: "POST", body: input });
  try {
    if (upload.mode === "api") {
      const formData = new FormData();
      formData.append("file", file);
      await request<DocumentRecord>(upload.url, { method: "POST", formData });
    } else {
      await uploadDirect(upload.url, upload.method, file, upload.headers);
    }
    return await request<DocumentRecord>(`/documents/${started.id}/confirm`, { method: "POST" });
  } catch (error) {
    await deleteDocument(started.id).catch(() => undefined);
    throw error;
  }
}

/* ── Where documents are kept ───────────────────────────────────────────── */

export const fetchStorageSettings = () => request<StorageSettings>("/storage");

export const setStorageProvider = (provider: StorageSettings["provider"]) =>
  request<StorageSettings>("/storage", { method: "PATCH", body: { provider } });

/** The Google consent-screen address to send the browser to. */
export const startGoogleConnect = () => request<{ authorizationUrl: string }>("/storage/google/connect", { method: "POST" });

export const disconnectGoogle = () => request<StorageSettings>("/storage/google/disconnect", { method: "POST" });
