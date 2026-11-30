"use client";

import { Button } from "@/shared/ui/primitives";
import { useGoogleLogin } from "../hooks";

/** Google's four-colour "G". Colours are the official brand values, kept as tokens in theme.css. */
function GoogleIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-4.5">
      <path className="fill-brand-google" d="M23 12.3c0-.8-.1-1.5-.2-2.2H12v4.2h6.2a5.3 5.3 0 0 1-2.3 3.5v2.9h3.7c2.2-2 3.4-5 3.4-8.4z" />
      <path className="fill-brand-google-green" d="M12 23.5c3.1 0 5.7-1 7.6-2.8l-3.7-2.9c-1 .7-2.4 1.1-3.9 1.1-3 0-5.5-2-6.4-4.7H1.8v3A11.5 11.5 0 0 0 12 23.5z" />
      <path className="fill-brand-google-yellow" d="M5.6 14.2a6.9 6.9 0 0 1 0-4.4v-3H1.8a11.5 11.5 0 0 0 0 10.4l3.8-3z" />
      <path className="fill-brand-google-red" d="M12 5.4c1.7 0 3.2.6 4.4 1.7l3.3-3.3A11.4 11.4 0 0 0 12 .5C7.6.5 3.8 3 1.8 6.8l3.8 3C6.5 7.3 9 5.4 12 5.4z" />
    </svg>
  );
}

export function GoogleButton({ next, label = "Continue with Google" }: { next: string; label?: string }) {
  const google = useGoogleLogin();
  return (
    <div className="grid gap-1.5">
      <Button
        variant="secondary"
        disabled={google.isPending}
        onClick={() => google.mutate(next)}
        className="h-10 w-full text-md"
      >
        <GoogleIcon />
        {google.isPending ? "Connecting..." : label}
      </Button>
      {google.isError && (
        <p role="alert" className="text-2xs text-destructive">
          {google.error.message || "Couldn't connect to Google. Try again."}
        </p>
      )}
    </div>
  );
}

/** "or" rule between Google and the other sign-in methods. */
export function OrDivider() {
  return (
    <div className="my-4 flex items-center gap-3 text-2xs text-subtle-foreground" role="separator">
      <span className="h-px flex-1 bg-border" />
      or
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
