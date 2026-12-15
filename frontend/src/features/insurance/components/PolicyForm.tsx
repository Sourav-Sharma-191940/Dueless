"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useForm, useWatch, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/shared/ui/primitives";
import { AttachFiles } from "@/shared/ui/AttachFiles";
import { toast } from "@/shared/ui/toast";
import { FormModal } from "@/shared/ui/FormModal";
import { DialogFooter } from "@/shared/ui/dialog";
import { AffixInput, CheckTile, Field, FormGrid, FormRow, FormSelect, Input, Textarea } from "@/shared/ui/form";
import { ApiError } from "@/shared/lib/api/types";
import { addDaysISO, addMonthsISO, todayISO } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { coveredSuggestions, frequencyLabels, lifeKinds, paymentMethods, policyKinds, premiumFrequencies } from "../constants";
import { useCreatePolicy, useUpdatePolicy } from "../hooks";
import type { Policy, PolicyInput } from "../types";

const money = (value: string) => /^\d+(\.\d{1,2})?$/.test(value);

const schema = z
  .object({
    // Step 1: which policy, and who is covered
    kind: z.string().min(1, "Select the type of policy."),
    insurer: z.string().trim().min(1, "Enter the insurer.").max(120, "Keep it under 120 characters."),
    planName: z.string().trim().max(120, "Keep it under 120 characters."),
    policyNumber: z.string().trim().max(60, "Keep it under 60 characters."),
    insured: z.string().trim().max(200, "Keep it under 200 characters."),
    // Step 2: cover and premium
    sumAssured: z.string().refine((v) => v === "" || (Number(v) > 0 && money(v)), "Enter an amount, with at most two decimals."),
    premium: z
      .string()
      .min(1, "Enter the premium.")
      .refine((v) => Number(v) > 0, "Enter an amount greater than zero.")
      .refine(money, "Use at most two decimal places."),
    premiumFrequency: z.string().min(1, "Select how the premium is paid."),
    startDate: z.string(),
    endDate: z.string(),
    nextPremiumDue: z.string(),
    premiumEndDate: z.string(),
    // Step 3: payment and extras
    paymentMethod: z.string(),
    policyholder: z.string().trim().max(120, "Keep it under 120 characters."),
    nominee: z.string().trim().max(120, "Keep it under 120 characters."),
    reminderEnabled: z.boolean(),
    notes: z.string().max(2000, "Keep it under 2000 characters."),
  })
  .superRefine((values, ctx) => {
    const issue = (path: FieldPath<Values>, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (values.premiumFrequency !== "Single" && !values.nextPremiumDue) issue("nextPremiumDue", "Enter when the next premium is due.");
    if (values.startDate && values.endDate && values.endDate < values.startDate) issue("endDate", "This cannot be before the start date.");
  });
type Values = z.infer<typeof schema>;

const STEPS: { title: string; fields: FieldPath<Values>[] }[] = [
  { title: "Which policy?", fields: ["kind", "insurer", "planName", "policyNumber", "insured"] },
  {
    title: "Cover and premium",
    fields: ["sumAssured", "premium", "premiumFrequency", "startDate", "nextPremiumDue", "endDate", "premiumEndDate"],
  },
  { title: "Payment and details", fields: ["paymentMethod", "policyholder", "nominee", "reminderEnabled", "notes"] },
];
const stepOf = (field: string) => STEPS.findIndex((step) => (step.fields as string[]).includes(field));

/** The premium date one cycle after `start`; empty for a single-premium policy. */
function oneCycleAfter(start: string, frequency: string) {
  switch (frequency) {
    case "Monthly":
      return addMonthsISO(start, 1);
    case "Quarterly":
      return addMonthsISO(start, 3);
    case "Half-yearly":
      return addMonthsISO(start, 6);
    case "Yearly":
      return addMonthsISO(start, 12);
    default:
      return "";
  }
}

/** Add a policy in three short steps, or edit one when `policy` is given. */
export function PolicyForm({
  policy,
  onClose,
  onSaved,
  attachFiles,
}: {
  policy?: Policy;
  onClose: () => void;
  onSaved: (saved: Policy, created: boolean) => void;
  /** Uploads files for a new policy; returns the names that failed. Supplied by the page route. */
  attachFiles?: (policyId: string, files: File[]) => Promise<string[]>;
}) {
  const create = useCreatePolicy();
  const update = useUpdatePolicy();
  const [files, setFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const pending = create.isPending || update.isPending || uploading;
  const [step, setStep] = useState(0);
  // Once the user has typed these dates themselves they are no longer suggested over.
  const dueTouched = useRef(!!policy);
  const endTouched = useRef(!!policy);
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
    mode: "onTouched",
    defaultValues: {
      kind: policy?.kind ?? "",
      insurer: policy?.insurer ?? "",
      planName: policy?.planName ?? "",
      policyNumber: policy?.policyNumber ?? "",
      insured: policy?.insured ?? "",
      sumAssured: policy?.sumAssured != null ? String(policy.sumAssured) : "",
      premium: policy ? String(policy.premium) : "",
      premiumFrequency: policy?.premiumFrequency ?? "Yearly",
      startDate: policy?.startDate ?? todayISO(),
      endDate: policy?.endDate ?? "",
      nextPremiumDue: policy?.nextPremiumDue ?? "",
      premiumEndDate: policy?.premiumEndDate ?? "",
      paymentMethod: policy?.paymentMethod ?? "",
      policyholder: policy?.policyholder ?? "",
      nominee: policy?.nominee ?? "",
      reminderEnabled: policy?.reminderEnabled ?? true,
      notes: policy?.notes ?? "",
    },
  });
  const values = useWatch({ control }) as Values;
  const life = lifeKinds.includes(values.kind);
  const single = values.premiumFrequency === "Single";

  /** Suggest the next premium (one cycle after the start) and, for a renewing policy, the cover end. */
  const suggest = () => {
    const { startDate, premiumFrequency, kind } = getValues();
    if (!startDate) return;
    if (!dueTouched.current) setValue("nextPremiumDue", oneCycleAfter(startDate, premiumFrequency));
    if (!endTouched.current && kind && !lifeKinds.includes(kind)) {
      setValue("endDate", addDaysISO(addMonthsISO(startDate, 12), -1));
    }
  };

  const onFieldChange = (event: ChangeEvent<HTMLDivElement>) => {
    const name = (event.target as HTMLInputElement).name;
    if (name === "nextPremiumDue") dueTouched.current = true;
    else if (name === "endDate") endTouched.current = true;
    else suggest();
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
    else setError("root", { message: error instanceof Error && error.message ? error.message : "Couldn't save the policy." });
  };

  const save = (form: Values) => {
    const input: PolicyInput = {
      ...form,
      sumAssured: form.sumAssured ? Number(form.sumAssured) : null,
      premium: Number(form.premium),
      nextPremiumDue: form.premiumFrequency === "Single" ? null : form.nextPremiumDue || null,
      premiumEndDate: form.premiumEndDate || null,
      startDate: form.startDate || null,
      endDate: form.endDate || null,
    };
    if (policy) {
      update.mutate({ id: policy.id, input }, { onSuccess: (saved) => onSaved(saved, false), onError: showServerErrors });
      return;
    }
    create.mutate(input, {
      onError: showServerErrors,
      onSuccess: async (saved) => {
        if (files.length && attachFiles) {
          setUploading(true);
          const failed = await attachFiles(saved.id, files);
          if (failed.length) {
            toast.error(`Policy saved, but these files didn't upload: ${failed.join(", ")}. Open the policy and use Add document.`);
          }
        }
        onSaved(saved, true);
      },
    });
  };
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (step < STEPS.length - 1) void next();
    else void handleSubmit(save)(event);
  };

  return (
    <FormModal
      title={policy ? "Edit policy" : "Add policy"}
      subtitle={policy ? "Update this policy's cover and premium." : "Three short steps to track a policy and its premium."}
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
        {step === 0 && (
<FormGrid>
          <FormRow>
            <Field label="Type of policy" required error={errors.kind?.message}>
              <FormSelect invalid={!!errors.kind} {...register("kind")}>
                <option value="">Select type</option>
                {policyKinds.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </FormSelect>
            </Field>
            <Field label="Insurer" required error={errors.insurer?.message}>
              <Input invalid={!!errors.insurer} placeholder="e.g. Star Health, LIC, HDFC Life" {...register("insurer")} />
            </Field>
          </FormRow>
          <FormRow>
            <Field label="Plan name" optional error={errors.planName?.message}>
              <Input placeholder="e.g. Family Health Optima" {...register("planName")} />
            </Field>
            <Field label="Policy number" optional error={errors.policyNumber?.message}>
              <Input {...register("policyNumber")} />
            </Field>
          </FormRow>
          <Field label="Who is covered?" optional error={errors.insured?.message}>
            <Input placeholder="Pick below or type names, e.g. Self, Spouse" {...register("insured")} />
          </Field>
          <div role="group" aria-label="Who is covered" className="-mt-1 flex flex-wrap gap-1.5">
            {coveredSuggestions.map((name) => {
              const names = values.insured ? values.insured.split(",").map((part) => part.trim()).filter(Boolean) : [];
              const on = names.includes(name);
              return (
                <Button
                  key={name}
                  variant={on ? "primary" : "secondary"}
                  aria-pressed={on}
                  className="h-7 px-2.5 text-2xs"
                  onClick={() => setValue("insured", (on ? names.filter((n) => n !== name) : [...names, name]).join(", "), { shouldValidate: true })}
                >
                  {name}
                </Button>
              );
            })}
          </div>
        </FormGrid>
)}

        {step === 1 && (
<FormGrid>
          <FormRow>
            <Field label="Premium in INR" required error={errors.premium?.message}>
              <AffixInput prefix="₹" type="number" min="0.01" step="0.01" inputMode="decimal" invalid={!!errors.premium} placeholder="0.00" {...register("premium")} />
            </Field>
            <Field label="How is it paid?" required error={errors.premiumFrequency?.message}>
              <FormSelect invalid={!!errors.premiumFrequency} {...register("premiumFrequency")}>
                {premiumFrequencies.map((item) => (
                  <option key={item} value={item}>
                    {frequencyLabels[item] ?? item}
                  </option>
                ))}
              </FormSelect>
            </Field>
          </FormRow>
          <Field label="Sum assured (cover amount)" optional error={errors.sumAssured?.message}>
            <AffixInput prefix="₹" type="number" min="0.01" step="0.01" inputMode="decimal" invalid={!!errors.sumAssured} placeholder="e.g. 1000000" {...register("sumAssured")} />
          </Field>
          <FormRow>
            <Field label="Cover starts" optional error={errors.startDate?.message}>
              <Input type="date" {...register("startDate")} />
            </Field>
            <Field
              label={life ? "Matures on" : "Cover valid until"}
              optional
              hint={life ? "The date the policy ends." : "The renewal date; paying the renewal premium extends it."}
              error={errors.endDate?.message}
            >
              <Input type="date" invalid={!!errors.endDate} {...register("endDate")} />
            </Field>
          </FormRow>
          {!single && (
            <FormRow>
              <Field label="Next premium due" required hint="Suggested from the start date and how it is paid." error={errors.nextPremiumDue?.message}>
                <Input type="date" invalid={!!errors.nextPremiumDue} {...register("nextPremiumDue")} />
              </Field>
              {life && (
                <Field label="Last premium date" optional hint="If you pay for fewer years than the cover lasts." error={errors.premiumEndDate?.message}>
                  <Input type="date" {...register("premiumEndDate")} />
                </Field>
              )}
            </FormRow>
          )}
        </FormGrid>
)}

        {step === 2 && (
<FormGrid>
          <FormRow>
            <Field label="Policyholder" optional error={errors.policyholder?.message}>
              <Input placeholder="Who owns the policy" {...register("policyholder")} />
            </Field>
            <Field label="Nominee" optional error={errors.nominee?.message}>
              <Input {...register("nominee")} />
            </Field>
          </FormRow>
          <Field label="Payment method" optional>
            <FormSelect {...register("paymentMethod")}>
              <option value="">Select method</option>
              {(policy?.paymentMethod && !paymentMethods.includes(policy.paymentMethod) ? [policy.paymentMethod, ...paymentMethods] : paymentMethods).map((item) => (
                <option key={item}>{item}</option>
              ))}
            </FormSelect>
          </Field>
          <CheckTile
            title="Premium reminder"
            description="Remind me before a premium is due."
            checked={values.reminderEnabled}
            onChange={(checked) => setValue("reminderEnabled", checked)}
            className="self-stretch"
          />
          <Field label="Notes" optional error={errors.notes?.message}>
            <Textarea placeholder="Waiting periods, riders, claim helpline..." {...register("notes")} />
          </Field>
          {!policy && attachFiles && (
            <Field label="Documents" optional hint="The policy document, receipts or claim papers. They are also saved under Documents.">
              <AttachFiles files={files} onChange={setFiles} disabled={pending} />
            </Field>
          )}
          {errors.root && (
            <p role="alert" className="rounded-sm bg-destructive-soft p-2.5 text-xs text-destructive">
              {errors.root.message}
            </p>
          )}
        </FormGrid>
)}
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
            {pending ? "Saving..." : policy ? "Save changes" : "Save policy"}
          </Button>
        )}
      </DialogFooter>
    </FormModal>
  );
}
