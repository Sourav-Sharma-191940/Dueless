"use client";

import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/shared/ui/primitives";
import { FormModal } from "@/shared/ui/FormModal";
import { DialogFooter } from "@/shared/ui/dialog";
import { AffixInput, Field, FormGrid, FormRow, FormSelect, Input, Textarea } from "@/shared/ui/form";
import { applyApiError } from "@/shared/lib/api/form-errors";
import { formatCurrency } from "@/shared/lib/format";
import { loanTypes } from "../constants";
import { useCreateLoan } from "../hooks";
import type { Loan } from "../types";

const money = /^\d+(\.\d{1,2})?$/;

const required = (label: string) =>
  z
    .string()
    .min(1, `Enter the ${label}.`)
    .refine((value) => Number(value) > 0, "Enter an amount greater than zero.")
    .refine((value) => money.test(value), "Use at most two decimal places.");

/** Blank is fine; otherwise a non-negative amount. */
const optional = z
  .string()
  .refine((value) => value === "" || money.test(value), "Enter an amount with at most two decimal places.");

const schema = z
  .object({
    loanNumber: z.string().trim().max(50, "Keep it under 50 characters."),
    name: z.string().trim().min(1, "Enter a loan name.").max(120, "Keep it under 120 characters."),
    lender: z.string().trim().min(1, "Enter a lender.").max(120, "Keep it under 120 characters."),
    type: z.string().min(1, "Select a loan type."),
    loanAmount: required("loan amount"),
    serviceCharge: optional,
    totalInterest: optional,
    interestRate: z
      .string()
      .refine((value) => value === "" || (Number(value) >= 0 && Number(value) <= 100), "Enter a rate between 0 and 100."),
    emiAmount: required("monthly EMI"),
    outstandingAmount: optional.refine((value) => value === "" || Number(value) > 0, "Enter an amount greater than zero."),
    startDate: z.string().min(1, "Choose the start date."),
    nextDueDate: z.string().min(1, "Choose the next due date."),
    notes: z.string().max(2000, "Keep it under 2000 characters."),
  })
  .superRefine((values, ctx) => {
    const total = Number(values.loanAmount) + Number(values.serviceCharge || 0) + Number(values.totalInterest || 0);
    if (values.outstandingAmount !== "" && Number(values.outstandingAmount) > total) {
      ctx.addIssue({
        code: "custom",
        path: ["outstandingAmount"],
        message: "This cannot be more than the total to repay.",
      });
    }
  });

type Values = z.infer<typeof schema>;

const FIELDS = [
  "loanNumber",
  "name",
  "lender",
  "type",
  "loanAmount",
  "serviceCharge",
  "totalInterest",
  "interestRate",
  "emiAmount",
  "outstandingAmount",
  "startDate",
  "nextDueDate",
  "notes",
] as const;

const amountInput = { prefix: "₹", type: "number", min: "0", step: "0.01", inputMode: "decimal" } as const;

export function AddLoanModal({ onClose, onSaved }: { onClose: () => void; onSaved: (loan: Loan) => void }) {
  const create = useCreateLoan();
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      loanNumber: "",
      name: "",
      lender: "",
      type: "",
      loanAmount: "",
      serviceCharge: "",
      totalInterest: "",
      interestRate: "",
      emiAmount: "",
      outstandingAmount: "",
      startDate: "",
      nextDueDate: "",
      notes: "",
    },
  });
  const [loanAmount, serviceCharge, totalInterest] = useWatch({
    control,
    name: ["loanAmount", "serviceCharge", "totalInterest"],
  });
  const total = Number(loanAmount || 0) + Number(serviceCharge || 0) + Number(totalInterest || 0);

  const onSubmit = (values: Values) =>
    create.mutate(
      {
        loanNumber: values.loanNumber,
        name: values.name,
        lender: values.lender,
        type: values.type,
        loanAmount: Number(values.loanAmount),
        serviceCharge: values.serviceCharge === "" ? undefined : Number(values.serviceCharge),
        totalInterest: values.totalInterest === "" ? undefined : Number(values.totalInterest),
        interestRate: values.interestRate === "" ? undefined : Number(values.interestRate),
        emiAmount: Number(values.emiAmount),
        outstandingAmount: values.outstandingAmount === "" ? undefined : Number(values.outstandingAmount),
        startDate: values.startDate,
        nextDueDate: values.nextDueDate,
        notes: values.notes,
      },
      {
        onSuccess: onSaved,
        onError: (error) => applyApiError(error, setError, FIELDS, "Couldn't save the loan."),
      },
    );

  return (
    <FormModal
      title="Add loan"
      subtitle="Enter the amounts exactly as your lender states them."
      onSubmit={handleSubmit(onSubmit)}
      onClose={onClose}
    >
      <FormGrid>
        <FormRow>
          <Field label="Loan name" required error={errors.name?.message}>
            <Input invalid={!!errors.name} placeholder="e.g. Home Loan" {...register("name")} />
          </Field>
          <Field label="Lender" required error={errors.lender?.message}>
            <Input invalid={!!errors.lender} placeholder="e.g. HDFC Bank" {...register("lender")} />
          </Field>
        </FormRow>
        <FormRow>
          <Field label="Loan type" required error={errors.type?.message}>
            <FormSelect invalid={!!errors.type} {...register("type")}>
              <option value="">Select loan type</option>
              {loanTypes.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </FormSelect>
          </Field>
          <Field label="Loan number" optional error={errors.loanNumber?.message}>
            <Input invalid={!!errors.loanNumber} placeholder="Account or agreement number" {...register("loanNumber")} />
          </Field>
        </FormRow>
        <FormRow>
          <Field label="Loan amount" required error={errors.loanAmount?.message}>
            <AffixInput {...amountInput} invalid={!!errors.loanAmount} placeholder="0" {...register("loanAmount")} />
          </Field>
          <Field label="Service charge" optional error={errors.serviceCharge?.message}>
            <AffixInput {...amountInput} invalid={!!errors.serviceCharge} placeholder="0" {...register("serviceCharge")} />
          </Field>
        </FormRow>
        <FormRow>
          <Field label="Total interest" optional error={errors.totalInterest?.message}>
            <AffixInput {...amountInput} invalid={!!errors.totalInterest} placeholder="0" {...register("totalInterest")} />
          </Field>
          <Field label="Interest rate (for reference)" optional error={errors.interestRate?.message}>
            <AffixInput
              suffix="%"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              invalid={!!errors.interestRate}
              placeholder="0.0"
              {...register("interestRate")}
            />
          </Field>
        </FormRow>
        <p className="rounded-sm bg-muted px-3 py-2.25 text-xs text-muted-foreground">
          Total to repay: <strong className="text-foreground">{formatCurrency(total)}</strong> (loan amount + service
          charge + interest). Zorvo does not calculate interest.
        </p>
        <FormRow>
          <Field label="Monthly EMI" required error={errors.emiAmount?.message}>
            <AffixInput {...amountInput} invalid={!!errors.emiAmount} placeholder="0" {...register("emiAmount")} />
          </Field>
          <Field label="Still to repay today" optional error={errors.outstandingAmount?.message}>
            <AffixInput
              {...amountInput}
              invalid={!!errors.outstandingAmount}
              placeholder="Leave blank for a new loan"
              {...register("outstandingAmount")}
            />
          </Field>
        </FormRow>
        <FormRow>
          <Field label="Loan start date" required error={errors.startDate?.message}>
            <Input type="date" invalid={!!errors.startDate} {...register("startDate")} />
          </Field>
          <Field label="Next EMI due date" required error={errors.nextDueDate?.message}>
            <Input type="date" invalid={!!errors.nextDueDate} {...register("nextDueDate")} />
          </Field>
        </FormRow>
        <p className="text-3xs text-subtle-foreground">
          The schedule is the amount still to repay divided into EMIs. These amounts cannot be changed after saving.
          Part payments and prepayments are how the balance changes.
        </p>
        <Field label="Notes" optional error={errors.notes?.message}>
          <Textarea placeholder="Add any helpful context..." {...register("notes")} />
        </Field>
        {errors.root && (
          <p role="alert" className="rounded-sm bg-destructive-soft p-2.5 text-xs text-destructive">
            {errors.root.message}
          </p>
        )}
      </FormGrid>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? "Saving..." : "Save loan"}
        </Button>
      </DialogFooter>
    </FormModal>
  );
}
