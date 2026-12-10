"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/shared/ui/primitives";
import { FormModal } from "@/shared/ui/FormModal";
import { DialogFooter } from "@/shared/ui/dialog";
import { Field, FormGrid, FormRow, FormSelect, Input, Textarea } from "@/shared/ui/form";
import { applyApiError } from "@/shared/lib/api/form-errors";
import { loanTypes } from "../constants";
import { useUpdateLoan } from "../hooks";
import type { Loan } from "../types";

const schema = z.object({
  loanNumber: z.string().trim().max(50, "Keep it under 50 characters."),
  interestRate: z
    .string()
    .refine((value) => value === "" || (Number(value) >= 0 && Number(value) <= 100), "Enter a rate between 0 and 100."),
  name: z.string().trim().min(1, "Enter a loan name.").max(120, "Keep it under 120 characters."),
  lender: z.string().trim().min(1, "Enter a lender.").max(120, "Keep it under 120 characters."),
  type: z.string().min(1, "Select a loan type."),
  notes: z.string().max(2000, "Keep it under 2000 characters."),
});
type Values = z.infer<typeof schema>;
const FIELDS = ["loanNumber", "interestRate", "name", "lender", "type", "notes"] as const;

/** Edits the descriptive fields. The amounts and dates are in "Fix loan terms" until a payment is recorded. */
export function EditLoanModal({
  loan,
  onClose,
  onSaved,
}: {
  loan: Loan;
  onClose: () => void;
  onSaved: () => void;
}) {
  const update = useUpdateLoan();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      loanNumber: loan.loanNumber,
      interestRate: loan.interestRate === null ? "" : String(loan.interestRate),
      name: loan.name,
      lender: loan.lender,
      type: loan.type,
      notes: loan.notes,
    },
  });

  const onSubmit = (values: Values) =>
    update.mutate(
      {
        id: loan.id,
        edit: { ...values, interestRate: values.interestRate === "" ? null : Number(values.interestRate) },
      },
      {
        onSuccess: onSaved,
        onError: (error) => applyApiError(error, setError, FIELDS, "Couldn't save the loan."),
      },
    );

  return (
    <FormModal
      title="Edit details"
      subtitle="Update the name, lender, type or notes."
      size="sm"
      onSubmit={handleSubmit(onSubmit)}
      onClose={onClose}
    >
      <FormGrid>
        <FormRow>
          <Field label="Loan name" required error={errors.name?.message}>
            <Input invalid={!!errors.name} {...register("name")} />
          </Field>
          <Field label="Lender" required error={errors.lender?.message}>
            <Input invalid={!!errors.lender} {...register("lender")} />
          </Field>
        </FormRow>
        <Field label="Loan type" required error={errors.type?.message}>
          <FormSelect invalid={!!errors.type} {...register("type")}>
            {[...new Set([loan.type, ...loanTypes])].map((item) => (
              <option key={item}>{item}</option>
            ))}
          </FormSelect>
        </Field>
        <FormRow>
          <Field label="Loan number" optional error={errors.loanNumber?.message}>
            <Input invalid={!!errors.loanNumber} {...register("loanNumber")} />
          </Field>
          <Field
            label="Interest rate (p.a.)"
            optional
            error={errors.interestRate?.message}
            hint="Changing it here does not change the amounts or the schedule."
          >
            <Input type="number" step="0.01" min="0" invalid={!!errors.interestRate} {...register("interestRate")} />
          </Field>
        </FormRow>
        <Field label="Notes" optional error={errors.notes?.message}>
          <Textarea {...register("notes")} />
        </Field>
        <p className="text-3xs text-subtle-foreground">
          {loan.termsEditable
            ? "To change the amounts, EMI, tenure or dates, use “Fix loan terms”."
            : "The amounts, EMI, tenure and dates are fixed now that a payment has been recorded: the payment history depends on them."}
        </p>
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
        <Button type="submit" disabled={update.isPending}>
          {update.isPending ? "Saving..." : "Save changes"}
        </Button>
      </DialogFooter>
    </FormModal>
  );
}
