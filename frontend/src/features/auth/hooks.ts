import { useMutation } from "@tanstack/react-query";
import { writeSession } from "@/shared/auth/session";
import { login, loginWithGoogle, requestOtp, requestPasswordReset, signup, verifyOtp } from "./api";

// Forms show their own inline error, so skip the global error toast.
const inlineError = { silentError: true } as const;

export const useLogin = () =>
  useMutation({ mutationFn: login, meta: inlineError, onSuccess: writeSession });

export const useSignup = () =>
  useMutation({ mutationFn: signup, meta: inlineError, onSuccess: writeSession });

export const useForgotPassword = () =>
  useMutation({ mutationFn: requestPasswordReset, meta: inlineError });

export const useGoogleLogin = () =>
  useMutation({
    mutationFn: loginWithGoogle,
    meta: inlineError,
    onSuccess: (user) => user && writeSession(user),
  });

export const useRequestOtp = () => useMutation({ mutationFn: requestOtp, meta: inlineError });

export const useVerifyOtp = () =>
  useMutation({ mutationFn: verifyOtp, meta: inlineError, onSuccess: writeSession });
