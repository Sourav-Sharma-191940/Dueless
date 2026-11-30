"use client";

import { useState } from "react";
import Link from "next/link";
import { Mail, Smartphone } from "lucide-react";
import { SegmentedControl } from "@/shared/ui/layout";
import { AuthCard } from "./components/AuthShell";
import { EmailLoginForm } from "./components/EmailLoginForm";
import { GoogleButton, OrDivider } from "./components/GoogleButton";
import { MobileOtpForm } from "./components/MobileOtpForm";
import { SampleModeNotice } from "./components/SampleModeNotice";
import { currentNextPath } from "./next-path";

type Method = "email" | "mobile";

export function LoginPage() {
  const [method, setMethod] = useState<Method>("email");
  return (
    <AuthCard
      title="Welcome back"
      subtitle="Sign in to your Personal Command Center."
      footer={
        <>
          New here?{" "}
          <Link href="/signup" className="font-semibold">
            Create an account
          </Link>
        </>
      }
    >
      <GoogleButton next={currentNextPath()} />
      <OrDivider />
      <SegmentedControl
        label="Sign-in method"
        className="mb-4"
        value={method}
        onChange={setMethod}
        options={[
          { value: "email", label: "Email", icon: Mail },
          { value: "mobile", label: "Mobile OTP", icon: Smartphone },
        ]}
      />
      {method === "email" ? <EmailLoginForm /> : <MobileOtpForm />}
      {method === "email" && (
        <SampleModeNotice>
          Sample mode: Google sign-in works without a server, and any valid email and password signs you in.
        </SampleModeNotice>
      )}
    </AuthCard>
  );
}
