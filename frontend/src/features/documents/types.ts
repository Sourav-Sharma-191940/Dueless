export type DocumentStatus = "Valid" | "Expiring soon" | "Expired";
export type StorageProviderName = "local" | "s3" | "gdrive";

export interface DocumentRecord {
  id: string;
  name: string;
  category: string;
  notes: string;
  /** "YYYY-MM-DD", or null when the document does not expire. */
  expiresOn: string | null;
  status: DocumentStatus;
  /** The loan this document belongs to, if any. */
  loan: string | null;
  loanName: string | null;
  /** The insurance policy this document belongs to, if any. */
  insurancePolicy: string | null;
  originalFilename: string;
  /** "PDF", "PNG", ... */
  fileType: string;
  contentType: string;
  sizeBytes: number;
  /** Safe to show in the browser (PDF and images). */
  canPreview: boolean;
  storageProvider: StorageProviderName;
  uploadStatus: "pending" | "ready";
  createdAt: string;
}

/** How the file must be sent, as decided by the storage provider. */
export interface UploadInstruction {
  /** "api": multipart POST to Dueless. "direct": PUT the raw bytes to the provider. */
  mode: "api" | "direct";
  method: string;
  /** A path on Dueless's API ("api") or a full address ("direct"). */
  url: string;
  headers: Record<string, string>;
}

export interface DocumentInput {
  name?: string;
  category: string;
  notes?: string;
  expiresOn?: string | null;
  loan?: string | null;
  insurancePolicy?: string | null;
}

export interface DocumentFilters {
  search?: string;
  category?: string;
  loan?: string;
  insurancePolicy?: string;
}

export interface DocumentSummary {
  totalDocuments: number;
  totalBytes: number;
  addedThisMonth: number;
  expiringSoon: number;
  expired: number;
  categoriesInUse: number;
  expiringWindowDays: number;
}

export interface StorageSettings {
  /** What new documents use: Dueless's own storage, or the workspace's Google Drive. */
  provider: "default" | "gdrive";
  defaultProvider: "local" | "s3";
  google: {
    /** The server has Google credentials, so connecting is possible. */
    configured: boolean;
    connected: boolean;
    email: string;
  };
}
