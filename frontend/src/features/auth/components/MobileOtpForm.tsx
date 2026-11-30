"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/shared/ui/primitives";
import { AffixInput, Field, FormGrid, Input } from "@/shared/ui/form";
import { isBackendConfigured } from "@/shared/lib/api/client";
import { SAMPLE_OTP, toE164 } from "../api";
import { useRequestOtp, useVerifyOtp } from "../hooks";
import { mobileSchema, otpSchema, type MobileValues, type OtpValues } from "../schemas";

const RESEND_SECONDS = 30;

/** Two steps: enter a mobile number, then the 6-digit code sent to it. */
export function MobileOtpForm() {
  const [phone, setPhone] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const requestOtp = useRequestOtp();
  const verifyOtp = useVerifyOtp();

  useEffect(() => {
    if (seconds <= 0) return;
    const timer = window.setTimeout(() => setSeconds((current) => current - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [seconds]);

  const mobileForm = useForm<MobileValues>({ resolver: zodResolver(mobileSchema), defaultValues: { phone: "" } });
  const otpForm = useForm<OtpValues>({ resolver: zodResolver(otpSchema), defaultValues: { code: "" } });

  const sendCode = (digits: string, onDone?: () => void) =>
    requestOtp.mutate(toE164(digits), {
      onSuccess: () => {
        setSeconds(RESEND_SECONDS);
        onDone?.();
      },
      onError: (error) =>
        mobileForm.setError("root", { message: error.message || "Couldn't send the code. Try again." }),
    });

  if (!phone) {
    return (
      <form
        onSubmit={mobileForm.handleSubmit(({ phone: digits }) => sendCode(digits, () => setPhone(digits)))}
        noValidate
      >
        <FormGrid>
          <Field
            label="Mobile number"
            required
            error={mobileForm.formState.errors.phone?.message}
            hint="We'll text you a 6-digit code."
          >
            <AffixInput
              prefix="+91"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              maxLength={10}
              placeholder="98765 43210"
              invalid={!!mobileForm.formState.errors.phone}
              {...mobileForm.register("phone")}
            />
          </Field>
          {mobileForm.formState.errors.root && (
            <p role="alert" className="rounded-sm bg-destructive-soft p-2.5 text-xs text-destructive">
              {mobileForm.formState.errors.root.message}
            </p>
          )}
          <Button type="submit" disabled={requestOtp.isPending} className="h-10 w-full">
            {requestOtp.isPending ? "Sending..." : "Send code"}
          </Button>
        </FormGrid>
      </form>
    );
  }

  return (
    <form
      onSubmit={otpForm.handleSubmit(({ code }) =>
        verifyOtp.mutate(
          { phone: toE164(phone), code },
          {
            onError: (error) =>
              otpForm.setError("root", { message: error.message || "Couldn't verify the code. Try again." }),
          },
        ),
      )}
      noValidate
    >
      <FormGrid>
        <p className="text-sm text-muted-foreground">
          Code sent to <strong className="text-foreground">+91 {phone}</strong>.{" "}
          <Button variant="bare" className="inline text-sm font-semibold text-primary" onClick={() => setPhone(null)}>
            Change number
          </Button>
        </p>
        <Field label="Verification code" required error={otpForm.formState.errors.code?.message}>
          <Input
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="······"
            aria-label="6-digit verification code"
            invalid={!!otpForm.formState.errors.code}
            className="text-center text-2xl tracking-[0.5em]"
            {...otpForm.register("code")}
          />
        </Field>
        {otpForm.formState.errors.root && (
          <p role="alert" className="rounded-sm bg-destructive-soft p-2.5 text-xs text-destructive">
            {otpForm.formState.errors.root.message}
          </p>
        )}
        <Button type="submit" disabled={verifyOtp.isPending} className="h-10 w-full">
          {verifyOtp.isPending ? "Verifying..." : "Verify and sign in"}
        </Button>
        <div className="text-center text-xs text-muted-foreground">
          {seconds > 0 ? (
            `Resend code in ${seconds}s`
          ) : (
            <Button variant="bare" className="text-xs font-semibold text-primary" onClick={() => sendCode(phone)}>
              Resend code
            </Button>
          )}
        </div>
        {!isBackendConfigured && (
          <p className="rounded-sm bg-muted p-2.5 text-xs text-muted-foreground">
            Sample mode: no SMS is sent. Use code <strong className="text-foreground">{SAMPLE_OTP}</strong>.
          </p>
        )}
      </FormGrid>
    </form>
  );
}
