"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/shared/ui/primitives";
import { FormModal } from "@/shared/ui/FormModal";
import { DialogFooter } from "@/shared/ui/dialog";
import { AffixInput, Field, FormGrid, FormRow, FormSelect, Input } from "@/shared/ui/form";
import { applyApiError } from "@/shared/lib/api/form-errors";
import { todayISO } from "@/shared/lib/format";
import { transactionKinds } from "../constants";
import { useAddTransaction } from "../hooks";
import type { Holding, TransactionKind } from "../types";

const schema = z.object({
  kind: z.string().min(1, "Select what happened."),
  amount: z
    .string()
    .min(1, "Enter an amount.")
    .refine((v) => Number(v) > 0, "Enter an amount greater than zero.")
    .refine((v) => /^\d+(\.\d{1,2})?$/.test(v), "Use at most two decimal places."),
  date: z.string().min(1, "Pick a date."),
  units: z.string().refine((v) => v === "" || (Number(v) > 0 && /^\d+(\.\d{1,4})?$/.test(v)), "Enter units, with at most four decimals."),
  note: z.string().trim().max(200, "Keep it under 200 characters."),
});
type Values = z.infer<typeof schema>;
const FIELDS = ["kind", "amount", "date", "units", "note"] as const;

/** Add one line to a holding's ledger: money in, money out, or interest earned. */
export function TransactionModal({
  holding,
  onClose,
  onSaved,
}: {
  holding: Holding;
  onClose: () => void;
  onSaved: () => void;
}) {
  const add = useAddTransaction();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: { kind: "Invest", amount: "", date: todayISO(), units: "", note: "" },
  });

  const onSubmit = (values: Values) =>
    add.mutate(
      {
        id: holding.id,
        input: {
          kind: values.kind as TransactionKind,
          amount: Number(values.amount),
          date: values.date,
          units: values.units ? Number(values.units) : null,
          note: values.note,
        },
      },
      { onSuccess: onSaved, onError: (error) => applyApiError(error, setError, FIELDS, "Couldn't save the entry.") },
    );

  return (
    <FormModal title="Add money movement" subtitle={`Record money going into or coming out of ${holding.name}.`} onSubmit={handleSubmit(onSubmit)} onClose={onClose}>
      <FormGrid>
        <Field label="What happened?" required error={errors.kind?.message}>
          <FormSelect invalid={!!errors.kind} {...register("kind")}>
            {transactionKinds.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label} · {item.hint}
              </option>
            ))}
          </FormSelect>
        </Field>
        <FormRow>
          <Field label="Amount in INR" required error={errors.amount?.message}>
            <AffixInput prefix="₹" type="number" min="0.01" step="0.01" inputMode="decimal" invalid={!!errors.amount} placeholder="0.00" {...register("amount")} />
          </Field>
          <Field label="Date" required error={errors.date?.message}>
            <Input type="date" invalid={!!errors.date} {...register("date")} />
          </Field>
        </FormRow>
        <Field label="Units" optional hint="For mutual funds, stocks or gold grams." error={errors.units?.message}>
          <Input type="number" min="0" step="0.0001" inputMode="decimal" invalid={!!errors.units} {...register("units")} />
        </Field>
        <Field label="Note" optional error={errors.note?.message}>
          <Input placeholder="e.g. Bonus invested" {...register("note")} />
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
        <Button type="submit" disabled={add.isPending}>
          {add.isPending ? "Saving..." : "Save entry"}
        </Button>
      </DialogFooter>
    </FormModal>
  );
}
