import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  deleteDocument,
  disconnectGoogle,
  fetchDocumentSummary,
  fetchDocuments,
  fetchExpiringDocuments,
  fetchStorageSettings,
  setStorageProvider,
  startGoogleConnect,
  updateDocument,
  uploadDocument,
} from "./api";
import type { DocumentFilters, DocumentInput, StorageSettings } from "./types";

export const documentKeys = {
  all: ["documents"] as const,
  list: (filters: DocumentFilters) => [...documentKeys.all, "list", filters] as const,
  summary: () => [...documentKeys.all, "summary"] as const,
  expiring: () => [...documentKeys.all, "expiring"] as const,
  storage: () => ["storage"] as const,
};

export const useDocuments = (filters: DocumentFilters = {}) =>
  useQuery({ queryKey: documentKeys.list(filters), queryFn: () => fetchDocuments(filters) });
export const useDocumentSummary = () =>
  useQuery({ queryKey: documentKeys.summary(), queryFn: fetchDocumentSummary });
export const useExpiringDocuments = () =>
  useQuery({ queryKey: documentKeys.expiring(), queryFn: fetchExpiringDocuments });
export const useStorageSettings = () =>
  useQuery({ queryKey: documentKeys.storage(), queryFn: fetchStorageSettings });

/** Any change can alter the list, the stat cards and the expiring list: refetch them all. */
function useRefreshAfter<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>, silent = false) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    meta: { silentError: silent },
    onSettled: () => queryClient.invalidateQueries({ queryKey: documentKeys.all }),
  });
}

// Forms show server errors under their fields, so their mutations skip the global toast.
export const useUploadDocument = () =>
  useRefreshAfter(
    ({ input, file }: { input: Parameters<typeof uploadDocument>[0]; file: File }) => uploadDocument(input, file),
    true,
  );
export const useUpdateDocument = () =>
  useRefreshAfter(
    ({ id, input }: { id: string; input: Partial<DocumentInput> }) => updateDocument(id, input),
    true,
  );
export const useDeleteDocument = () => useRefreshAfter((id: string) => deleteDocument(id));

function useStorageMutation<TInput>(mutationFn: (input: TInput) => Promise<StorageSettings>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (settings) => queryClient.setQueryData(documentKeys.storage(), settings),
  });
}
export const useSetStorageProvider = () => useStorageMutation(setStorageProvider);
export const useDisconnectGoogle = () => useStorageMutation(() => disconnectGoogle());
export const useStartGoogleConnect = () => useMutation({ mutationFn: startGoogleConnect });

/**
 * Uploads files for a record that was just created. Returns the names of the files that failed, so
 * the form can say so without losing the record.
 */
export function useAttachFiles(link: "loan" | "insurancePolicy", category: string) {
  const { mutateAsync } = useUploadDocument();
  return async (recordId: string, files: File[]): Promise<string[]> => {
    const failed: string[] = [];
    for (const file of files) {
      try {
        await mutateAsync({
          file,
          input: { category, [link]: recordId, filename: file.name, sizeBytes: file.size },
        });
      } catch {
        failed.push(file.name);
      }
    }
    return failed;
  };
}
