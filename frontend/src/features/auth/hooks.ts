import { useMutation } from "@tanstack/react-query";
import { useSessionActions } from "@/shared/auth/session";
import { login, signup } from "./api";

// Forms show their own inline error, so skip the global error toast.
const inlineError = { silentError: true } as const;

export function useLogin() {
  const { signIn } = useSessionActions();
  return useMutation({ mutationFn: login, meta: inlineError, onSuccess: signIn });
}

export function useSignup() {
  const { signIn } = useSessionActions();
  return useMutation({ mutationFn: signup, meta: inlineError, onSuccess: signIn });
}
