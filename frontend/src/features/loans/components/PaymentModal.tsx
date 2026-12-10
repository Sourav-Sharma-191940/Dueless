"use client";

import { Check } from "lucide-react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/shared/ui/primitives";
import { FormModal } from "@/shared/ui/FormModal";
import { DialogFooter } from "@/shared/ui/dialog";
import { AffixInput, Field, FormGrid, FormRow, FormSelect, Input, Textarea } from "@/shared/ui/form";
import { InfoTile, SegmentedControl } from "@/shared/ui/layout";
import { applyApiError } from "@/shared/lib/api/form-errors";
import { formatCurrency, formatDate, todayISO } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { partPaymentModes, paymentKinds, paymentMethods } from "../constants";
import { useLoanSchedule, useRecordPayment } from "../hooks";
import type { Loan, PaymentInput, PaymentKind } from "../types";

const money = /^\d+(\.\d{1,2})?$/;

const schema = z
  .object({
    loanId: z.string().min(1, "Choose a loan."),
    kind: z.enum(["EMI", "Part payment", "Full prepayment"]),
    paidOn: z.string().min(1, "Choose the payment date."),
    paymentMethod: z.string().min(1, "Select a payment method."),
    amount: z.string(),
    installmentCount: z.string().refine((value) => /^[1-9]\d*$/.test(value), "Enter how many EMIs, at least 1."),
    mode: z.enum(["reduce_tenure", "reduce_emi"]),
    fee: z.string().refine((value) => value === "" || money.test(value), "Use at most two decimal places."),
    reference: z.string().max(100, "Keep it under 100 characters."),
    notes: z.string().max(2000, "Keep it under 2000 characters."),
  })
  .superRefine((values, ctx) => {
    if (values.kind === "Part payment" && !(Number(values.amount) > 0 && money.test(values.amount))) {
      ctx.addIssue({ code: "custom", path: ["amount"], message: "Enter the amount you are paying." });
    }
  });
type Values = z.infer<typeof schema>;
const FIELDS = ["paidOn", "paymentMethod", "amount", "installmentCount", "mode", "fee", "reference", "notes"] as const;

/** Records money paid towards a loan: the next scheduled EMI, an extra part payment, or closing it. */
export function PaymentModal({
  loans,
  selectedLoan,
  onClose,
  onSaved,
}: {
  /** Loans that still have something to repay. */
  loans: Loan[];
  selectedLoan?: Loan;
  onClose: () => void;
  onSaved: (kind: PaymentKind) => void;
}) {
  const record = useRecordPayment();
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    control,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      loanId: selectedLoan?.id ?? "",
      kind: "EMI",
      paidOn: todayISO(),
      paymentMethod: "",
      amount: "",
      installmentCount: "1",
      mode: "reduce_tenure",
      fee: "",
      reference: "",
      notes: "",
    },
  });
  const [loanId, kind, amount, mode, count] = useWatch({
    control,
    name: ["loanId", "kind", "amount", "mode", "installmentCount"],
  });
  const loan = loans.find((item) => item.id === loanId);
  // The EMIs this payment covers, for the total and the "paid up to" date.
  const schedule = useLoanSchedule(kind === "EMI" && loan ? loan.id : null);
  const covered = (schedule.data ?? []).filter((row) => row.paidOn === null).slice(0, Number(count) || 0);
  const coveredTotal = covered.reduce((sum, row) => sum + row.total, 0);

  const onSubmit = (values: Values) => {
    if (!loan) return;
    const details = {
      paidOn: values.paidOn,
      paymentMethod: values.paymentMethod,
      reference: values.reference,
      notes: values.notes,
    };
    const fee = values.fee === "" ? undefined : Number(values.fee);
    let input: PaymentInput;
    if (values.kind === "EMI") {
      if (loan.nextInstallmentNumber === null) return;
      if (Number(values.installmentCount) > loan.remainingInstallments) {
        setError("installmentCount", { message: `Only ${loan.remainingInstallments} EMIs are left.` });
        return;
      }
      input = {
        ...details,
        kind: "EMI",
        installmentNumber: loan.nextInstallmentNumber,
        installmentCount: Number(values.installmentCount),
      };
    } else if (values.kind === "Part payment") {
      if (Number(values.amount) >= loan.outstandingAmount) {
        setError("amount", { message: "This clears the whole loan. Choose “Close loan” instead." });
        return;
      }
      input = {
        ...details,
        kind: "Part payment",
        amount: Number(values.amount),
        mode: values.mode,
        fee,
        expectedOutstanding: loan.outstandingAmount,
      };
    } else {
      input = { ...details, kind: "Full prepayment", fee, expectedOutstanding: loan.outstandingAmount };
    }
    record.mutate(
      { id: loan.id, input },
      {
        onSuccess: () => onSaved(values.kind),
        onError: (error) => applyApiError(error, setError, FIELDS, "Couldn't record the payment."),
      },
    );
  };

  const remaining = loan ? loan.outstandingAmount - Number(amount || 0) : 0;

  return (
    <FormModal
      title="Record payment"
      subtitle="Confirm the payment details before recording."
      size="sm"
      onSubmit={handleSubmit(onSubmit)}
      onClose={onClose}
    >
      <FormGrid>
        <Field label="Select loan" required error={errors.loanId?.message}>
          <FormSelect invalid={!!errors.loanId} {...register("loanId")}>
            <option value="">Choose a loan</option>
            {loans.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} · {item.lender}
              </option>
            ))}
          </FormSelect>
        </Field>
        <SegmentedControl<PaymentKind>
          label="Type of payment"
          value={kind}
          onChange={(value) => setValue("kind", value)}
          options={paymentKinds}
        />

        {loan && kind === "EMI" && loan.nextInstallmentNumber !== null && loan.nextDueDate && loan.nextInstallmentAmount !== null && (
          <>
            <div className="grid grid-cols-2 gap-2.25">
              <InfoTile label={`Installment #${loan.nextInstallmentNumber}`} value={formatCurrency(loan.nextInstallmentAmount)} />
              <InfoTile label="Due date" value={formatDate(loan.nextDueDate)} />
            </div>
            <Field
              label="Number of EMIs"
              required
              error={errors.installmentCount?.message}
              hint="More than 1 pays EMIs in advance: the next due date moves on."
            >
              <Input
                type="number"
                min="1"
                max={loan.remainingInstallments}
                step="1"
                inputMode="numeric"
                invalid={!!errors.installmentCount}
                {...register("installmentCount")}
              />
            </Field>
            {Number(count) > 1 && covered.length === Number(count) && (
              <p className="rounded-sm bg-muted px-3 py-2.25 text-xs text-muted-foreground">
                Paying <strong className="text-foreground">{formatCurrency(coveredTotal)}</strong> for EMIs #
                {covered[0].number}–#{covered[covered.length - 1].number}, up to{" "}
                {formatDate(covered[covered.length - 1].dueDate)}.
              </p>
            )}
          </>
        )}

        {loan && kind === "Part payment" && (
          <>
            <Field label="Amount paid" required error={errors.amount?.message}>
              <AffixInput
                prefix="₹"
                type="number"
                min="0.01"
                step="0.01"
                inputMode="decimal"
                invalid={!!errors.amount}
                placeholder="0"
                {...register("amount")}
              />
            </Field>
            <div role="radiogroup" aria-label="What should change" className="grid gap-1.75">
              {partPaymentModes.map((option) => (
                <label
                  key={option.value}
                  className={cn(
                    "flex cursor-pointer items-start gap-2.25 rounded-md border border-border p-2.75 text-xs",
                    mode === option.value && "border-primary-accent bg-primary-soft",
                  )}
                >
                  <input type="radio" value={option.value} className="mt-0.5" {...register("mode")} />
                  <span className="grid gap-0.5">
                    <strong>{option.title}</strong>
                    <small className="text-subtle-foreground">{option.detail}</small>
                  </span>
                </label>
              ))}
            </div>
            <p className="rounded-sm bg-muted px-3 py-2.25 text-xs text-muted-foreground">
              Still to repay after this:{" "}
              <strong className="text-foreground">{formatCurrency(Math.max(remaining, 0))}</strong>
            </p>
          </>
        )}

        {loan && kind === "Full prepayment" && (
          <p className="rounded-sm bg-muted px-3 py-2.25 text-xs text-muted-foreground">
            Pays off everything still owed:{" "}
            <strong className="text-foreground">{formatCurrency(loan.outstandingAmount)}</strong>. The loan closes and
            its remaining EMIs are removed.
          </p>
        )}

        <FormRow>
          <Field label="Payment date" required error={errors.paidOn?.message}>
            <Input type="date" max={todayISO()} invalid={!!errors.paidOn} {...register("paidOn")} />
          </Field>
          <Field label="Payment method" required error={errors.paymentMethod?.message}>
            <FormSelect invalid={!!errors.paymentMethod} {...register("paymentMethod")}>
              <option value="">Select payment method</option>
              {paymentMethods.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </FormSelect>
          </Field>
        </FormRow>
        {kind !== "EMI" && (
          <Field label="Charge by the lender" optional error={errors.fee?.message}>
            <AffixInput
              prefix="₹"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              invalid={!!errors.fee}
              placeholder="e.g. prepayment or foreclosure fee"
              {...register("fee")}
            />
          </Field>
        )}
        <Field label="Reference number" optional error={errors.reference?.message}>
          <Input placeholder="e.g. UTR or transaction ID" {...register("reference")} />
        </Field>
        <Field label="Notes" optional error={errors.notes?.message}>
          <Textarea placeholder="Add payment notes..." {...register("notes")} />
        </Field>
        {errors.root && (
          <p role="alert" className="rounded-sm bg-destructive-soft p-2.5 text-xs text-destructive">
            {errors.root.message}
          </p>
        )}
      </FormGrid>
      <p className="mt-3 flex items-center gap-1.5 rounded-sm bg-primary-soft px-2.5 py-2.25 text-3xs text-primary-strong">
        <Check size="0.875rem" className="shrink-0" />
        {kind === "EMI"
          ? Number(count) > 1
            ? "Marks these EMIs as paid. Advance EMIs do not lower the interest; a part payment does."
            : "Marks the next scheduled EMI as paid."
          : kind === "Part payment"
            ? "A charge is recorded but does not reduce what you owe."
            : "This closes the loan and cannot be undone."}
      </p>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={record.isPending || !loan}>
          {record.isPending ? "Recording..." : kind === "Full prepayment" ? "Close loan" : "Record payment"}
        </Button>
      </DialogFooter>
    </FormModal>
  );
}
