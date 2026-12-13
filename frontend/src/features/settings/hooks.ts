import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCurrentUser, useSessionActions, type SessionUser } from "@/shared/auth/session";
import {
  changePassword,
  deleteAccount,
  fetchSessions,
  fetchSettings,
  revokeOtherSessions,
  updateProfile,
  updateSettings,
  type ProfileInput,
} from "./api";
import type { ActiveSession, Settings } from "./data";

export const settingsKeys = {
  all: ["settings"] as const,
  settings: () => [...settingsKeys.all, "preferences"] as const,
  sessions: () => [...settingsKeys.all, "sessions"] as const,
};

// Forms show their own inline error, so skip the global error toast.
const inlineError = { silentError: true } as const;

export const useSettings = () => useQuery({ queryKey: settingsKeys.settings(), queryFn: fetchSettings });

export function useUpdateSettings() {
  const queryClient = useQueryClient();
  const user = useCurrentUser();
  const { updateUser } = useSessionActions();
  return useMutation({
    mutationFn: updateSettings,
    onSuccess: (saved) => {
      queryClient.setQueryData<Settings>(settingsKeys.settings(), saved);
      updateUser({ ...user, landingPage: saved.preferences.landingPage });
    },
  });
}

export function useUpdateProfile() {
  const { updateUser } = useSessionActions();
  return useMutation({
    mutationFn: (input: ProfileInput) => updateProfile(input),
    meta: inlineError,
    onSuccess: (updated: SessionUser) => updateUser(updated),
  });
}

export const useChangePassword = () => useMutation({ mutationFn: changePassword, meta: inlineError });

export const useSessions = () => useQuery({ queryKey: settingsKeys.sessions(), queryFn: fetchSessions });

export function useRevokeOtherSessions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: revokeOtherSessions,
    onSuccess: () =>
      queryClient.setQueryData<ActiveSession[]>(settingsKeys.sessions(), (current) =>
        (current ?? []).filter((item) => item.current),
      ),
  });
}

export const useDeleteAccount = () => useMutation({ mutationFn: deleteAccount });
