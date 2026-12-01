"use client";

import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/shared/ui/primitives";
import { FormModal } from "@/shared/ui/FormModal";
import { DialogFooter } from "@/shared/ui/dialog";
import { AffixInput, CheckTile, Field, FormGrid, FormRow, FormSelect, Input, Textarea } from "@/shared/ui/form";
import { applyApiError } from "@/shared/lib/api/form-errors";
import { billCategories, billFrequencies, billPaymentMethods } from "../constants";
import { useCreateBill, useUpdateBill } from "../hooks";
import type { Bill } from "../types";

const schema = z.object({
  name: z.string().trim().min(1, "Enter a bill name.").max(120, "Keep it under 120 characters."),
  payee: z.string().trim().min(1, "Enter a payee.").max(120, "Keep it under 120 characters."),
  category: z.string().min(1, "Select a category."),
  amount: z
    .string()
    .min(1, "Enter an amount.")
    .refine((value) => Number(value) > 0, "Enter an amount greater than zero.")
    .refine((value) => /^\d+(\.\d{1,2})?$/.test(value), "Use at most two decimal places."),
  dueDate: z.string().min(1, "Pick a due date."),
  frequency: z.string().min(1, "Select a frequency."),
  paymentMethod: z.string(),
  paymentAccount: z.string().trim().max(120, "Keep it under 120 characters."),
  reminderEnabled: z.boolean(),
  notes: z.string().max(2000, "Keep it under 2000 characters."),
});
type Values = z.infer<typeof schema>;

const FIELDS = [
  "name",
  "payee",
  "category",
  "amount",
  "dueDate",
  "frequency",
  "paymentMethod",
  "paymentAccount",
  "notes",
] as const;

/** Keep a value the record already has even when it is not one of the standard choices. */
const withCurrent = (options: string[], current: string | undefined) =>
  current && !options.includes(current) ? [current, ...options] : options;

/** Add / edit form. Pass `bill` to edit; omit it to add. */
export function BillForm({
  bill,
  onClose,
  onSaved,
}: {
  bill?: Bill;
  onClose: () => void;
  onSaved: (saved: Bill, created: boolean) => void;
}) {
  const create = useCreateBill(true);
  const update = useUpdateBill();
  const pending = create.isPending || update.isPending;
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
      name: bill?.name ?? "",
      payee: bill?.payee ?? "",
      category: bill?.category ?? "",
      amount: bill ? String(bill.amount) : "",
      dueDate: bill?.dueDate ?? "",
      frequency: bill?.frequency ?? "",
      paymentMethod: bill?.paymentMethod ?? "",
      paymentAccount: bill?.paymentAccount ?? "",
      reminderEnabled: bill?.reminderEnabled ?? true,
      notes: bill?.notes ?? "",
    },
  });
  const reminderEnabled = useWatch({ control, name: "reminderEnabled" });

  const onSubmit = (values: Values) => {
    const input = { ...values, amount: Number(values.amount) };
    const callbacks = {
      onSuccess: (saved: Bill) => onSaved(saved, !bill),
      onError: (error: unknown) => applyApiError(error, setError, FIELDS, "Couldn't save the bill."),
    };
    if (bill) update.mutate({ id: bill.id, input }, callbacks);
    else create.mutate(input, callbacks);
  };

  return (
    <FormModal
      title={bill ? "Edit bill" : "Add bill"}
      subtitle={
        bill
          ? "Update bill details and payment preferences."
          : "Add a bill to track its due date and payment status."
      }
      onSubmit={handleSubmit(onSubmit)}
      onClose={onClose}
    >
      <FormGrid>
        <FormRow>
          <Field label="Bill name" required error={errors.name?.message}>
            <Input invalid={!!errors.name} placeholder="e.g. Electricity Bill" {...register("name")} />
          </Field>
          <Field label="Payee / Provider" required error={errors.payee?.message}>
            <Input invalid={!!errors.payee} placeholder="e.g. Tata Power" {...register("payee")} />
          </Field>
        </FormRow>
        <FormRow>
          <Field label="Category" required error={errors.category?.message}>
            <FormSelect invalid={!!errors.category} {...register("category")}>
              <option value="">Select category</option>
              {withCurrent(billCategories, bill?.category).map((item) => (
                <option key={item}>{item}</option>
              ))}
            </FormSelect>
          </Field>
          <Field label="Amount in INR" required error={errors.amount?.message}>
            <AffixInput
              prefix="₹"
              type="number"
              min="0.01"
              step="0.01"
              inputMode="decimal"
              invalid={!!errors.amount}
              placeholder="0.00"
              {...register("amount")}
            />
          </Field>
        </FormRow>
        <FormRow>
          <Field label="Due date" required error={errors.dueDate?.message}>
            <Input type="date" invalid={!!errors.dueDate} {...register("dueDate")} />
          </Field>
          <Field label="Billing frequency" required error={errors.frequency?.message}>
            <FormSelect invalid={!!errors.frequency} {...register("frequency")}>
              <option value="">Select frequency</option>
              {billFrequencies.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </FormSelect>
          </Field>
        </FormRow>
        <FormRow>
          <Field label="Payment method" optional error={errors.paymentMethod?.message}>
            <FormSelect {...register("paymentMethod")}>
              <option value="">Select method</option>
              {withCurrent(billPaymentMethods, bill?.paymentMethod).map((item) => (
                <option key={item}>{item}</option>
              ))}
            </FormSelect>
          </Field>
          <Field label="Account" optional error={errors.paymentAccount?.message}>
            <Input placeholder="e.g. HDFC card ending 4821" {...register("paymentAccount")} />
          </Field>
        </FormRow>
        <CheckTile
          title="Payment reminder"
          description="Notify me before this bill is due."
          checked={reminderEnabled}
          onChange={(checked) => setValue("reminderEnabled", checked)}
          className="self-stretch"
        />
        <Field label="Notes" optional error={errors.notes?.message}>
          <Textarea placeholder="Add reference numbers or helpful context..." {...register("notes")} />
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
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : bill ? "Save changes" : "Save bill"}
        </Button>
      </DialogFooter>
    </FormModal>
  );
}
