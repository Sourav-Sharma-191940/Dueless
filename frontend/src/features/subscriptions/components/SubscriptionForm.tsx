"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useForm, useWatch, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/shared/ui/primitives";
import { FormModal } from "@/shared/ui/FormModal";
import { DialogFooter } from "@/shared/ui/dialog";
import { AffixInput, CheckTile, Field, FormGrid, FormRow, FormSelect, Input, Textarea } from "@/shared/ui/form";
import { ApiError } from "@/shared/lib/api/types";
import { addDaysISO, addMonthsISO, formatCurrency, formatDate, todayISO } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import {
  billingFrequencies,
  cycleChoices,
  forWhomSuggestions,
  intervalUnits,
  presets,
  rechargeDays,
  reminderTimings,
  subscriptionCategories,
  subscriptionPaymentMethods,
  trialLengths,
} from "../constants";
import { useCreateSubscription, useUpdateSubscription } from "../hooks";
import type { Subscription, SubscriptionInput } from "../types";

const schema = z
  .object({
    // Step 1: what is it, and who is it for
    name: z.string().trim().min(1, "Enter a subscription name.").max(120, "Keep it under 120 characters."),
    category: z.string().min(1, "Select a category."),
    plan: z.string().trim().max(80, "Keep it under 80 characters."),
    forWhom: z.string().trim().max(60, "Keep it under 60 characters."),
    accountNumber: z.string().trim().max(60, "Keep it under 60 characters."),
    // Step 2: cost, cycle and dates
    amount: z
      .string()
      .min(1, "Enter an amount.")
      .refine((value) => Number(value) > 0, "Enter an amount greater than zero.")
      .refine((value) => /^\d+(\.\d{1,2})?$/.test(value), "Use at most two decimal places."),
    frequency: z.enum(billingFrequencies, { message: "Select how often it renews." }),
    intervalCount: z.string(),
    intervalUnit: z.enum(intervalUnits),
    trial: z.boolean(),
    startDate: z.string().min(1, "Choose the start date."),
    renewalDate: z.string().min(1, "Choose the date."),
    // Step 3: payment, reminder and extras
    paymentMethod: z.string(),
    paymentAccount: z.string().trim().max(120, "Keep it under 120 characters."),
    reminderEnabled: z.boolean(),
    reminderTiming: z.string(),
    website: z.string().trim().max(200, "Keep it under 200 characters."),
    endDate: z.string(),
    notes: z.string().max(2000, "Keep it under 2000 characters."),
  })
  .superRefine((values, ctx) => {
    const issue = (path: FieldPath<Values>, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    const count = Number(values.intervalCount);
    if (values.frequency === "Custom" && !(Number.isInteger(count) && count >= 1 && count <= 1095)) {
      issue("intervalCount", "Enter a whole number from 1 to 1095.");
    }
    if (values.startDate && values.renewalDate && values.renewalDate < values.startDate) {
      issue("renewalDate", "This cannot be before the start date.");
    }
    if (values.startDate && values.endDate && values.endDate < values.startDate) {
      issue("endDate", "The end date cannot be before the start date.");
    }
  });

type Values = z.infer<typeof schema>;

const STEPS: { title: string; fields: FieldPath<Values>[] }[] = [
  { title: "What is it?", fields: ["name", "category", "plan", "forWhom", "accountNumber"] },
  {
    title: "Cost and dates",
    fields: ["amount", "frequency", "intervalCount", "intervalUnit", "trial", "startDate", "renewalDate"],
  },
  {
    title: "Payment and reminder",
    fields: ["paymentMethod", "paymentAccount", "reminderEnabled", "reminderTiming", "website", "endDate", "notes"],
  },
];
const stepOf = (field: string) => STEPS.findIndex((step) => (step.fields as string[]).includes(field));

/** Keep a value the record already has even when it is not one of the standard choices. */
const withCurrent = (options: readonly string[], current: string | undefined) =>
  current && !options.includes(current) ? [current, ...options] : [...options];

/** The renewal date that follows `start` by one billing cycle. */
function oneCycleAfter(start: string, values: Pick<Values, "frequency" | "intervalCount" | "intervalUnit">) {
  const count = Number(values.intervalCount);
  switch (values.frequency) {
    case "Weekly":
      return addDaysISO(start, 7);
    case "Quarterly":
      return addMonthsISO(start, 3);
    case "Yearly":
      return addMonthsISO(start, 12);
    case "Custom":
      if (!Number.isInteger(count) || count < 1) return "";
      if (values.intervalUnit === "Months") return addMonthsISO(start, count);
      return addDaysISO(start, values.intervalUnit === "Weeks" ? count * 7 : count);
    default:
      return addMonthsISO(start, 1);
  }
}

const cycleWords = (values: Values) => {
  if (values.frequency !== "Custom") return cycleChoices.find((c) => c.value === values.frequency)?.label ?? "";
  const unit = values.intervalUnit.toLowerCase();
  return Number(values.intervalCount) === 1 ? `Every ${unit.slice(0, -1)}` : `Every ${values.intervalCount || "N"} ${unit}`;
};

/** Add a subscription in three short steps, or edit one when `item` is given. */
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
  const [step, setStep] = useState(0);
  const [preset, setPreset] = useState<(typeof presets)[number]>();
  // Once the user has typed a renewal date themselves it is no longer suggested over.
  const renewalTouched = useRef(!!item);
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    getValues,
    trigger,
    control,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    // Check a field when the user leaves it, then on every change, so a fixed error clears at once.
    mode: "onTouched",
    defaultValues: {
      name: item?.name ?? "",
      category: item?.category ?? "",
      plan: item?.plan ?? "",
      forWhom: item?.forWhom ?? "",
      accountNumber: item?.accountNumber ?? "",
      amount: item ? String(item.amount) : "",
      frequency: item?.frequency ?? "Monthly",
      intervalCount: item?.intervalCount ? String(item.intervalCount) : "",
      intervalUnit: item?.intervalUnit || "Days",
      trial: item?.status === "Trial",
      startDate: item?.startDate ?? todayISO(),
      renewalDate: item?.renewalDate ?? "",
      paymentMethod: item?.paymentMethod ?? "",
      paymentAccount: item?.paymentAccount ?? "",
      reminderEnabled: item?.reminderEnabled ?? true,
      reminderTiming: item?.reminderTiming ?? "3 days before",
      website: item?.website ?? "",
      endDate: item?.endDate ?? "",
      notes: item?.notes ?? "",
    },
  });
  const values = useWatch({ control }) as Values;

  /** Suggest the renewal date from the start date and cycle, until the user picks one. */
  const suggestRenewal = () => {
    if (renewalTouched.current) return;
    const current = getValues();
    if (!current.startDate) return;
    const suggestion = current.trial ? addDaysISO(current.startDate, 7) : oneCycleAfter(current.startDate, current);
    setValue("renewalDate", suggestion, { shouldValidate: !!errors.renewalDate });
  };
  const onFieldChange = (event: ChangeEvent<HTMLDivElement>) => {
    const name = (event.target as HTMLInputElement).name;
    if (name === "renewalDate") renewalTouched.current = true;
    else if (["startDate", "frequency", "intervalCount", "intervalUnit"].includes(name)) suggestRenewal();
  };

  const applyPreset = (next: (typeof presets)[number]) => {
    setPreset(next);
    setValue("category", next.category, { shouldValidate: !!errors.category });
    setValue("frequency", next.frequency);
    setValue("intervalCount", next.intervalCount ? String(next.intervalCount) : "");
    setValue("intervalUnit", next.intervalUnit ?? "Days");
    suggestRenewal();
  };
  const setTrial = (checked: boolean) => {
    setValue("trial", checked);
    suggestRenewal();
  };
  const setTrialLength = (length: (typeof trialLengths)[number]) => {
    renewalTouched.current = true;
    const start = getValues("startDate") || todayISO();
    const end = length.months ? addMonthsISO(start, length.months) : addDaysISO(start, length.days ?? 0);
    setValue("renewalDate", end, { shouldValidate: true });
  };

  const next = async () => {
    if (await trigger(STEPS[step].fields)) setStep(step + 1);
  };

  const showServerErrors = (error: unknown) => {
    let earliest: number | null = null;
    if (error instanceof ApiError && error.details) {
      for (const [key, messages] of Object.entries(error.details)) {
        const index = stepOf(key);
        if (index < 0 || !messages[0]) continue;
        setError(key as FieldPath<Values>, { message: messages[0] });
        earliest = earliest === null ? index : Math.min(earliest, index);
      }
    }
    if (earliest !== null) setStep(earliest);
    else setError("root", { message: error instanceof Error && error.message ? error.message : "Couldn't save the subscription." });
  };

  const save = (form: Values) => {
    const custom = form.frequency === "Custom";
    const input: SubscriptionInput = {
      ...form,
      amount: Number(form.amount),
      intervalCount: custom ? Number(form.intervalCount) : null,
      intervalUnit: custom ? form.intervalUnit : "",
      endDate: form.endDate || null,
      // Paused and cancelled stay as they are; the trial box only switches Trial and Active.
      status: form.trial ? "Trial" : item && item.status !== "Trial" ? item.status : "Active",
    };
    const callbacks = { onSuccess: (saved: Subscription) => onSaved(saved, !item), onError: showServerErrors };
    if (item) update.mutate({ id: item.id, input }, callbacks);
    else create.mutate(input, callbacks);
  };
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (step < STEPS.length - 1) void next();
    else void handleSubmit(save)(event);
  };

  const custom = values.frequency === "Custom";
  const amount = Number(values.amount);

  return (
    <FormModal
      title={item ? "Edit subscription" : "Add subscription"}
      subtitle={
        item ? "Update this recurring payment and renewal details." : "Three short steps to track a recurring payment."
      }
      onSubmit={onSubmit}
      onClose={onClose}
    >
      <div className="mb-4 grid gap-2">
        <div className="flex gap-1.5" aria-hidden>
          {STEPS.map((entry, index) => (
            <span key={entry.title} className={cn("h-1 flex-1 rounded-full", index <= step ? "bg-primary-accent" : "bg-muted")} />
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Step {step + 1} of {STEPS.length} · <strong className="text-foreground">{STEPS[step].title}</strong>
        </p>
      </div>

      <div className="contents" onChange={onFieldChange}>
        <FormGrid>
          {step === 0 && (
            <>
              {!item && (
                <div role="group" aria-label="Start from a preset" className="flex flex-wrap gap-2">
                  {presets.map((option) => (
                    <Button
                      key={option.label}
                      variant={preset === option ? "primary" : "secondary"}
                      aria-pressed={preset === option}
                      onClick={() => applyPreset(option)}
                    >
                      {option.label}
                    </Button>
                  ))}
                </div>
              )}
              <Field label="Subscription name" required error={errors.name?.message}>
                <Input invalid={!!errors.name} placeholder={preset?.namePlaceholder ?? "e.g. Netflix"} {...register("name")} />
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
              <Field label="Who is it for?" optional error={errors.forWhom?.message}>
                <Input placeholder="Pick one below or type a name" {...register("forWhom")} />
              </Field>
              <div role="group" aria-label="Who is it for" className="-mt-1 flex flex-wrap gap-1.5">
                {forWhomSuggestions.map((name) => (
                  <Button
                    key={name}
                    variant={values.forWhom === name ? "primary" : "secondary"}
                    aria-pressed={values.forWhom === name}
                    className="h-7 px-2.5 text-2xs"
                    onClick={() => setValue("forWhom", values.forWhom === name ? "" : name, { shouldValidate: true })}
                  >
                    {name}
                  </Button>
                ))}
              </div>
              <Field label={preset?.numberLabel ?? "Mobile, account or consumer number"} optional error={errors.accountNumber?.message}>
                <Input {...register("accountNumber")} />
              </Field>
            </>
          )}

          {step === 1 && (
            <>
              <FormRow>
                <Field
                  label={values.trial ? "Amount charged after the trial" : "Amount in INR"}
                  required
                  error={errors.amount?.message}
                  hint={values.trial ? "The price for each cycle once the free period ends. Not 0." : undefined}
                >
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
                <Field
                  label="How often does it renew?"
                  required
                  error={errors.frequency?.message}
                  hint={
                    custom
                      ? undefined
                      : values.frequency === "Monthly"
                        ? "Falls on the same date each month. For a 28 or 30-day plan choose “Every N days”."
                        : undefined
                  }
                >
                  <FormSelect invalid={!!errors.frequency} {...register("frequency")}>
                    {cycleChoices.map((choice) => (
                      <option key={choice.value} value={choice.value}>
                        {choice.label}
                      </option>
                    ))}
                  </FormSelect>
                </Field>
              </FormRow>
              {custom && (
                <>
                  <FormRow>
                    <Field label="Renews every" required error={errors.intervalCount?.message}>
                      <Input
                        type="number"
                        min="1"
                        max="1095"
                        step="1"
                        inputMode="numeric"
                        invalid={!!errors.intervalCount}
                        placeholder="28"
                        {...register("intervalCount")}
                      />
                    </Field>
                    <Field label="Unit" required>
                      <FormSelect {...register("intervalUnit")}>
                        {intervalUnits.map((unit) => (
                          <option key={unit} value={unit}>
                            {unit.toLowerCase()}
                          </option>
                        ))}
                      </FormSelect>
                    </Field>
                  </FormRow>
                  <div role="group" aria-label="Common recharge validity" className="-mt-1 flex flex-wrap gap-1.5">
                    {rechargeDays.map((days) => {
                      const chosen = values.intervalUnit === "Days" && values.intervalCount === String(days);
                      return (
                        <Button
                          key={days}
                          variant={chosen ? "primary" : "secondary"}
                          aria-pressed={chosen}
                          className="h-7 px-2.5 text-2xs"
                          onClick={() => {
                            setValue("intervalCount", String(days), { shouldValidate: !!errors.intervalCount });
                            setValue("intervalUnit", "Days");
                            suggestRenewal();
                          }}
                        >
                          {days} days
                        </Button>
                      );
                    })}
                  </div>
                </>
              )}
              <CheckTile
                title="Free trial"
                description="Free (or ₹1) until the first charge date, then the amount below every cycle until you cancel."
                checked={values.trial}
                onChange={setTrial}
                className="self-auto"
              />
              <FormRow>
                <Field label={values.trial ? "Trial started on" : "Started on"} required error={errors.startDate?.message}>
                  <Input type="date" invalid={!!errors.startDate} {...register("startDate")} />
                </Field>
                <Field
                  label={values.trial ? "First charge on" : "Next renewal date"}
                  required
                  error={errors.renewalDate?.message}
                  hint={values.trial ? "The day the free period ends and the first payment is taken." : "The next date a payment is due."}
                >
                  <Input type="date" invalid={!!errors.renewalDate} {...register("renewalDate")} />
                </Field>
              </FormRow>
              {values.trial && (
                <div role="group" aria-label="Trial length" className="-mt-1 flex flex-wrap items-center gap-1.5 text-2xs text-muted-foreground">
                  Trial length:
                  {trialLengths.map((length) => (
                    <Button
                      key={length.label}
                      variant="secondary"
                      className="h-7 px-2.5 text-2xs"
                      onClick={() => setTrialLength(length)}
                    >
                      {length.label}
                    </Button>
                  ))}
                </div>
              )}
            </>
          )}

          {step === 2 && (
            <>
              <p className="rounded-sm bg-muted px-3 py-2.25 text-xs text-muted-foreground">
                <strong className="text-foreground">{values.name}</strong>
                {values.forWhom && <> for {values.forWhom}</>}:{" "}
                <strong className="text-foreground">{amount > 0 ? formatCurrency(amount) : "—"}</strong>{" "}
                {cycleWords(values).toLowerCase()}.{" "}
                {values.trial ? "First charge" : "Next payment"} on{" "}
                <strong className="text-foreground">{values.renewalDate ? formatDate(values.renewalDate) : "—"}</strong>.
              </p>
              <FormRow>
                <Field label="Payment method" optional error={errors.paymentMethod?.message}>
                  <FormSelect {...register("paymentMethod")}>
                    <option value="">Select method</option>
                    {withCurrent(subscriptionPaymentMethods, item?.paymentMethod).map((method) => (
                      <option key={method}>{method}</option>
                    ))}
                  </FormSelect>
                </Field>
                <Field label="Payment account" optional error={errors.paymentAccount?.message}>
                  <Input placeholder="e.g. HDFC card ending 4821" {...register("paymentAccount")} />
                </Field>
              </FormRow>
              <FormRow>
                <CheckTile
                  title="Renewal reminder"
                  description={values.trial ? "Remind me to cancel before the trial ends." : "Notify me before this payment renews."}
                  checked={values.reminderEnabled}
                  onChange={(checked) => setValue("reminderEnabled", checked)}
                />
                <Field label="Reminder timing">
                  <FormSelect disabled={!values.reminderEnabled} {...register("reminderTiming")}>
                    {reminderTimings.map((timing) => (
                      <option key={timing}>{timing}</option>
                    ))}
                  </FormSelect>
                </Field>
              </FormRow>
              <details className="text-xs" open={!!(errors.endDate || errors.website || errors.notes)}>
                <summary className="cursor-pointer text-primary-accent">More details (optional)</summary>
                <div className="mt-3 grid gap-3">
                  <Field
                    label="End date"
                    optional
                    error={errors.endDate?.message}
                    hint="Nothing is due after this date, e.g. a 6-month gym plan."
                  >
                    <Input type="date" invalid={!!errors.endDate} {...register("endDate")} />
                  </Field>
                  <Field label="Website or service URL" optional error={errors.website?.message}>
                    <Input placeholder="service.com" {...register("website")} />
                  </Field>
                  <Field label="Notes" optional error={errors.notes?.message}>
                    <Textarea placeholder="Add any helpful context..." {...register("notes")} />
                  </Field>
                </div>
              </details>
            </>
          )}

          {errors.root && (
            <p role="alert" className="rounded-sm bg-destructive-soft p-2.5 text-xs text-destructive">
              {errors.root.message}
            </p>
          )}
        </FormGrid>
      </div>

      <DialogFooter>
        {step > 0 ? (
          <Button variant="secondary" onClick={() => setStep(step - 1)}>
            Back
          </Button>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        )}
        {step < STEPS.length - 1 ? (
          <Button type="submit">Next</Button>
        ) : (
          <Button type="submit" disabled={pending}>
            {pending ? "Saving..." : item ? "Save changes" : "Save subscription"}
          </Button>
        )}
      </DialogFooter>
    </FormModal>
  );
}
