"use client";

import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/shared/ui/primitives";
import { FormModal } from "@/shared/ui/FormModal";
import { DialogFooter } from "@/shared/ui/dialog";
import { AffixInput, CheckTile, Field, FormGrid, FormRow, FormSelect, Input, Textarea } from "@/shared/ui/form";
import { applyApiError } from "@/shared/lib/api/form-errors";
import {
  billingFrequencies,
  reminderTimings,
  subscriptionCategories,
  subscriptionPaymentMethods,
  subscriptionStatuses,
} from "../constants";
import { useCreateSubscription, useUpdateSubscription } from "../hooks";
import type { Subscription } from "../types";

const schema = z
  .object({
    name: z.string().trim().min(1, "Enter a subscription name.").max(120, "Keep it under 120 characters."),
    category: z.string().min(1, "Select a category."),
    plan: z.string().trim().max(80, "Keep it under 80 characters."),
    amount: z
      .string()
      .min(1, "Enter an amount.")
      .refine((value) => Number(value) > 0, "Enter an amount greater than zero.")
      .refine((value) => /^\d+(\.\d{1,2})?$/.test(value), "Use at most two decimal places."),
    frequency: z.enum(billingFrequencies, { message: "Select a billing frequency." }),
    startDate: z.string().min(1, "Choose the start date."),
    renewalDate: z.string().min(1, "Choose the next renewal date."),
    status: z.enum(subscriptionStatuses),
    paymentMethod: z.string(),
    paymentAccount: z.string().trim().max(120, "Keep it under 120 characters."),
    website: z.string().trim().max(200, "Keep it under 200 characters."),
    reminderEnabled: z.boolean(),
    reminderTiming: z.string(),
    notes: z.string().max(2000, "Keep it under 2000 characters."),
  })
  .superRefine((values, ctx) => {
    if (values.startDate && values.renewalDate && values.renewalDate < values.startDate) {
      ctx.addIssue({
        code: "custom",
        path: ["renewalDate"],
        message: "The renewal date cannot be before the start date.",
      });
    }
  });

type Values = z.infer<typeof schema>;

const FIELDS = [
  "name",
  "category",
  "plan",
  "amount",
  "frequency",
  "startDate",
  "renewalDate",
  "status",
  "paymentMethod",
  "paymentAccount",
  "website",
  "reminderTiming",
  "notes",
] as const;

/** Keep a value the record already has even when it is not one of the standard choices. */
const withCurrent = (options: readonly string[], current: string | undefined) =>
  current && !options.includes(current) ? [current, ...options] : [...options];

/** Add a subscription, or edit one when `item` is given. */
export function SubscriptionForm({
  item,
  onClose,
  onSaved,
}: {
  item?: Subscription;
  onClose: () => void;
  onSaved: (saved: Subscription, created: boolean) => void;
}) {
  const create = useCreateSubscription();
  const update = useUpdateSubscription(true);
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
      name: item?.name ?? "",
      category: item?.category ?? "",
      plan: item?.plan ?? "",
      amount: item ? String(item.amount) : "",
      frequency: item?.frequency ?? ("" as Values["frequency"]),
      startDate: item?.startDate ?? "",
      renewalDate: item?.renewalDate ?? "",
      status: item?.status ?? "Active",
      paymentMethod: item?.paymentMethod ?? "",
      paymentAccount: item?.paymentAccount ?? "",
      website: item?.website ?? "",
      reminderEnabled: item?.reminderEnabled ?? true,
      reminderTiming: item?.reminderTiming ?? "3 days before",
      notes: item?.notes ?? "",
    },
  });
  const reminderEnabled = useWatch({ control, name: "reminderEnabled" });

  const onSubmit = (values: Values) => {
    const input = { ...values, amount: Number(values.amount) };
    const callbacks = {
      onSuccess: (saved: Subscription) => onSaved(saved, !item),
      onError: (error: unknown) => applyApiError(error, setError, FIELDS, "Couldn't save the subscription."),
    };
    if (item) update.mutate({ id: item.id, input }, callbacks);
    else create.mutate(input, callbacks);
  };

  return (
    <FormModal
      title={item ? "Edit subscription" : "Add subscription"}
      subtitle={
        item
          ? "Update this recurring payment and renewal details."
          : "Track a recurring payment and its next renewal."
      }
      onSubmit={handleSubmit(onSubmit)}
      onClose={onClose}
    >
      <FormGrid>
        <Field label="Subscription name" required error={errors.name?.message}>
          <Input invalid={!!errors.name} placeholder="e.g. Netflix" {...register("name")} />
        </Field>
        <FormRow>
          <Field label="Category" required error={errors.category?.message}>
            <FormSelect invalid={!!errors.category} {...register("category")}>
              <option value="">Select category</option>
              {withCurrent(subscriptionCategories, item?.category).map((category) => (
                <option key={category}>{category}</option>
              ))}
            </FormSelect>
          </Field>
          <Field label="Plan name" optional error={errors.plan?.message}>
            <Input placeholder="e.g. Premium" {...register("plan")} />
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
          <Field label="Billing frequency" required error={errors.frequency?.message}>
            <FormSelect invalid={!!errors.frequency} {...register("frequency")}>
              <option value="">Select frequency</option>
              {billingFrequencies.map((frequency) => (
                <option key={frequency}>{frequency}</option>
              ))}
            </FormSelect>
          </Field>
        </FormRow>
        <FormRow>
          <Field label="Start date" required error={errors.startDate?.message}>
            <Input type="date" invalid={!!errors.startDate} {...register("startDate")} />
          </Field>
          <Field label="Next renewal date" required error={errors.renewalDate?.message}>
            <Input type="date" invalid={!!errors.renewalDate} {...register("renewalDate")} />
          </Field>
        </FormRow>
        <FormRow>
          <Field label="Status" required error={errors.status?.message}>
            <FormSelect {...register("status")}>
              {subscriptionStatuses.map((status) => (
                <option key={status}>{status}</option>
              ))}
            </FormSelect>
          </Field>
          <Field label="Payment method" optional error={errors.paymentMethod?.message}>
            <FormSelect {...register("paymentMethod")}>
              <option value="">Select method</option>
              {withCurrent(subscriptionPaymentMethods, item?.paymentMethod).map((method) => (
                <option key={method}>{method}</option>
              ))}
            </FormSelect>
          </Field>
        </FormRow>
        <FormRow>
          <Field label="Payment account" optional error={errors.paymentAccount?.message}>
            <Input placeholder="e.g. HDFC card ending 4821" {...register("paymentAccount")} />
          </Field>
          <Field label="Website or service URL" optional error={errors.website?.message}>
            <Input placeholder="service.com" {...register("website")} />
          </Field>
        </FormRow>
        <FormRow>
          <CheckTile
            title="Renewal reminder"
            description="Notify me before this payment renews."
            checked={reminderEnabled}
            onChange={(checked) => setValue("reminderEnabled", checked)}
          />
          <Field label="Reminder timing">
            <FormSelect disabled={!reminderEnabled} {...register("reminderTiming")}>
              {reminderTimings.map((timing) => (
                <option key={timing}>{timing}</option>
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
          {pending ? "Saving..." : item ? "Save changes" : "Save subscription"}
        </Button>
      </DialogFooter>
    </FormModal>
  );
}
