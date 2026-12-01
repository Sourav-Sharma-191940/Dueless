"use client";

import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/shared/ui/primitives";
import { SegmentedControl } from "@/shared/ui/layout";
import { FormModal } from "@/shared/ui/FormModal";
import { DialogFooter } from "@/shared/ui/dialog";
import { AffixInput, Field, FormGrid, FormRow, FormSelect, Input, Textarea } from "@/shared/ui/form";
import { applyApiError } from "@/shared/lib/api/form-errors";
import { todayISO } from "@/shared/lib/format";
import { expenseCategories, incomeCategories, paymentMethods } from "../constants";
import { useCreateTransaction, useUpdateTransaction } from "../hooks";
import type { Transaction, TransactionType } from "../types";

const schema = z.object({
  type: z.enum(["Expense", "Income"]),
  description: z.string().trim().min(1, "Enter a description.").max(200, "Keep it under 200 characters."),
  merchant: z.string().trim().max(120, "Keep it under 120 characters."),
  amount: z
    .string()
    .min(1, "Enter an amount.")
    .refine((value) => Number(value) > 0, "Enter an amount greater than zero.")
    .refine((value) => /^\d+(\.\d{1,2})?$/.test(value), "Use at most two decimal places."),
  category: z.string().min(1, "Select a category."),
  date: z.string().min(1, "Choose a date."),
  paymentMethod: z.string().min(1, "Select a payment method."),
  notes: z.string().max(2000, "Keep it under 2000 characters."),
});
type Values = z.infer<typeof schema>;

const FIELDS = ["type", "description", "merchant", "amount", "category", "date", "paymentMethod", "notes"] as const;

/** Add a transaction, or edit one when `transaction` is given. */
export function TransactionFormModal({
  transaction,
  onClose,
  onSaved,
}: {
  transaction?: Transaction;
  onClose: () => void;
  onSaved: (saved: Transaction, created: boolean) => void;
}) {
  const create = useCreateTransaction();
  const update = useUpdateTransaction();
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
      type: transaction?.type ?? "Expense",
      description: transaction?.description ?? "",
      merchant: transaction?.merchant ?? "",
      amount: transaction ? String(transaction.amount) : "",
      category: transaction?.category ?? "",
      date: transaction?.date ?? todayISO(),
      paymentMethod: transaction?.paymentMethod ?? "",
      notes: transaction?.notes ?? "",
    },
  });

  const type = useWatch({ control, name: "type" });
  const categories = type === "Expense" ? expenseCategories : incomeCategories;
  // Keep a category the record already has, even if it isn't one of the standard choices.
  const options =
    transaction && transaction.type === type && !categories.includes(transaction.category)
      ? [transaction.category, ...categories]
      : categories;

  const onSubmit = (values: Values) => {
    const input = { ...values, amount: Number(values.amount) };
    const options = {
      onSuccess: (saved: Transaction) => onSaved(saved, !transaction),
      onError: (error: unknown) => applyApiError(error, setError, FIELDS, "Couldn't save the transaction."),
    };
    if (transaction) update.mutate({ id: transaction.id, input }, options);
    else create.mutate(input, options);
  };

  return (
    <FormModal
      title={transaction ? "Edit transaction" : "Add transaction"}
      subtitle={transaction ? "Update this entry." : "Record a new expense or income entry."}
      onSubmit={handleSubmit(onSubmit)}
      onClose={onClose}
    >
      <SegmentedControl<TransactionType>
        label="Transaction type"
        className="mb-3"
        value={type}
        onChange={(value) => {
          setValue("type", value);
          setValue("category", "");
        }}
        options={[
          { value: "Expense", icon: ArrowDownRight },
          { value: "Income", icon: ArrowUpRight },
        ]}
      />
      <FormGrid>
        <FormRow>
          <Field label="Description" required error={errors.description?.message}>
            <Input invalid={!!errors.description} placeholder="e.g. Grocery shopping" {...register("description")} />
          </Field>
          <Field label="Merchant" optional error={errors.merchant?.message}>
            <Input invalid={!!errors.merchant} placeholder="e.g. Nature's Basket" {...register("merchant")} />
          </Field>
        </FormRow>
        <FormRow>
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
          <Field label="Category" required error={errors.category?.message}>
            <FormSelect invalid={!!errors.category} {...register("category")}>
              <option value="">Select category</option>
              {options.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </FormSelect>
          </Field>
        </FormRow>
        <FormRow>
          <Field label="Transaction date" required error={errors.date?.message}>
            <Input type="date" invalid={!!errors.date} {...register("date")} />
          </Field>
          <Field label="Payment method" required error={errors.paymentMethod?.message}>
            <FormSelect invalid={!!errors.paymentMethod} {...register("paymentMethod")}>
              <option value="">Select method</option>
              {paymentMethods.map((method) => (
                <option key={method}>{method}</option>
              ))}
            </FormSelect>
          </Field>
        </FormRow>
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
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : transaction ? "Save changes" : "Save transaction"}
        </Button>
      </DialogFooter>
    </FormModal>
  );
}
