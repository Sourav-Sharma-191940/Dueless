"use client";

import Link from "next/link";
import { AuthCard } from "./components/AuthShell";
import { EmailLoginForm } from "./components/EmailLoginForm";

export function LoginPage() {
  return (
    <AuthCard
      title="Welcome back"
      subtitle="Sign in to Dueless."
      footer={
        <>
          New here?{" "}
          <Link href="/signup" className="font-semibold">
            Create an account
          </Link>
        </>
      }
    >
      <EmailLoginForm />
    </AuthCard>
  );
}
