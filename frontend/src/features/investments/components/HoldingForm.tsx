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
import { addMonthsISO, todayISO } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { contributionFrequencies, holdingKinds, ownerSuggestions, termKinds } from "../constants";
import { useAddTransaction, useCreateHolding, useUpdateHolding } from "../hooks";
import type { Holding, HoldingInput } from "../types";

const money = (value: string) => /^\d+(\.\d{1,2})?$/.test(value);
const optionalMoney = (message: string) => z.string().refine((v) => v === "" || (Number(v) > 0 && money(v)), message);

const schema = z
  .object({
    // Step 1: what is it, and whose is it
    kind: z.string().min(1, "Select the type."),
    name: z.string().trim().min(1, "Enter a name.").max(120, "Keep it under 120 characters."),
    institution: z.string().trim().max(120, "Keep it under 120 characters."),
    reference: z.string().trim().max(60, "Keep it under 60 characters."),
    owner: z.string().trim().max(60, "Keep it under 60 characters."),
    // Step 2: where it stands
    investedSoFar: optionalMoney("Enter an amount, with at most two decimals."),
    currentValue: z.string().refine((v) => v === "" || (Number(v) >= 0 && money(v)), "Enter an amount, with at most two decimals."),
    interestRate: z
      .string()
      .refine((v) => v === "" || (Number(v) >= 0 && Number(v) <= 100 && money(v)), "Enter a rate from 0 to 100."),
    startDate: z.string(),
    maturityDate: z.string(),
    // Step 3: repeating instalment and extras
    contribution: optionalMoney("Enter an amount, with at most two decimals."),
    contributionFrequency: z.string(),
    nextContributionDate: z.string(),
    reminderEnabled: z.boolean(),
    notes: z.string().max(2000, "Keep it under 2000 characters."),
  })
  .superRefine((values, ctx) => {
    const issue = (path: FieldPath<Values>, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (values.startDate && values.maturityDate && values.maturityDate < values.startDate) {
      issue("maturityDate", "This cannot be before the start date.");
    }
    const amount = !!values.contribution;
    if (amount && !values.contributionFrequency) issue("contributionFrequency", "Select how often it is paid.");
    if (!amount && values.contributionFrequency) issue("contribution", "Enter the instalment amount.");
    if (amount && !values.nextContributionDate) issue("nextContributionDate", "Enter when the next instalment is due.");
  });
type Values = z.infer<typeof schema>;

const STEPS: { title: string; fields: FieldPath<Values>[] }[] = [
  { title: "What is it?", fields: ["kind", "name", "institution", "reference", "owner"] },
  { title: "Where it stands", fields: ["investedSoFar", "currentValue", "interestRate", "startDate", "maturityDate"] },
  {
    title: "Instalments and notes",
    fields: ["contribution", "contributionFrequency", "nextContributionDate", "reminderEnabled", "notes"],
  },
];
const stepOf = (field: string) => STEPS.findIndex((step) => (step.fields as string[]).includes(field));
const MONTHS: Record<string, number> = { Monthly: 1, Quarterly: 3, "Half-yearly": 6, Yearly: 12 };

/** Add a holding in three short steps, or edit one when `holding` is given. */
export function HoldingForm({
  holding,
  onClose,
  onSaved,
}: {
  holding?: Holding;
  onClose: () => void;
  onSaved: (saved: Holding, created: boolean) => void;
}) {
  const create = useCreateHolding();
  const update = useUpdateHolding();
  const addLine = useAddTransaction();
  const pending = create.isPending || update.isPending || addLine.isPending;
  const [step, setStep] = useState(0);
  // Once the user has typed the date themselves it is no longer suggested over.
  const dueTouched = useRef(!!holding);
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
      kind: holding?.kind ?? "",
      name: holding?.name ?? "",
      institution: holding?.institution ?? "",
      reference: holding?.reference ?? "",
      owner: holding?.owner ?? "",
      investedSoFar: "",
      currentValue: "",
      interestRate: holding?.interestRate != null ? String(holding.interestRate) : "",
      startDate: holding?.startDate ?? "",
      maturityDate: holding?.maturityDate ?? "",
      contribution: holding?.contribution != null ? String(holding.contribution) : "",
      contributionFrequency: holding?.contributionFrequency ?? "",
      nextContributionDate: holding?.nextContributionDate ?? "",
      reminderEnabled: holding?.reminderEnabled ?? true,
      notes: holding?.notes ?? "",
    },
  });
  const values = useWatch({ control }) as Values;
  const termLike = termKinds.includes(values.kind);

  /** Suggest the next instalment one cycle from today, until the user picks a date. */
  const suggest = () => {
    const { contribution, contributionFrequency } = getValues();
    if (dueTouched.current || !contribution || !MONTHS[contributionFrequency]) return;
    setValue("nextContributionDate", addMonthsISO(todayISO(), MONTHS[contributionFrequency]));
  };

  const onFieldChange = (event: ChangeEvent<HTMLDivElement>) => {
    const name = (event.target as HTMLInputElement).name;
    if (name === "nextContributionDate") dueTouched.current = true;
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
    else setError("root", { message: error instanceof Error && error.message ? error.message : "Couldn't save the investment." });
  };

  const save = (form: Values) => {
    const input: HoldingInput = {
      kind: form.kind,
      name: form.name,
      institution: form.institution,
      reference: form.reference,
      owner: form.owner,
      interestRate: form.interestRate ? Number(form.interestRate) : null,
      startDate: form.startDate || null,
      maturityDate: form.maturityDate || null,
      contribution: form.contribution ? Number(form.contribution) : null,
      contributionFrequency: form.contribution ? form.contributionFrequency : "",
      nextContributionDate: form.contribution ? form.nextContributionDate : null,
      reminderEnabled: form.reminderEnabled,
      notes: form.notes,
      ...(holding || !form.currentValue ? {} : { currentValue: Number(form.currentValue) }),
    };
    if (holding) {
      update.mutate({ id: holding.id, input }, { onSuccess: (saved) => onSaved(saved, false), onError: showServerErrors });
      return;
    }
    create.mutate(input, {
      onError: showServerErrors,
      onSuccess: (saved) => {
        // What is already in it becomes the first line of the ledger.
        if (!form.investedSoFar) return onSaved(saved, true);
        addLine.mutate(
          {
            id: saved.id,
            input: { kind: "Invest", amount: Number(form.investedSoFar), date: form.startDate || todayISO(), note: "Opening balance" },
          },
          { onSuccess: (withLine) => onSaved(withLine, true), onError: () => onSaved(saved, true) },
        );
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
      title={holding ? "Edit investment" : "Add investment"}
      subtitle={holding ? "Update this investment's details." : "Three short steps to track an investment."}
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
              <Field label="Type" required error={errors.kind?.message}>
                <FormSelect invalid={!!errors.kind} {...register("kind")}>
                  <option value="">Select type</option>
                  {holdingKinds.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </FormSelect>
              </Field>
              <Field label="Name" required error={errors.name?.message}>
                <Input invalid={!!errors.name} placeholder="e.g. Nifty 50 index fund" {...register("name")} />
              </Field>
            </FormRow>
            <FormRow>
              <Field label="Bank, AMC or broker" optional error={errors.institution?.message}>
                <Input placeholder="e.g. SBI, Zerodha" {...register("institution")} />
              </Field>
              <Field label="Folio or account number" optional error={errors.reference?.message}>
                <Input {...register("reference")} />
              </Field>
            </FormRow>
            <Field label="Whose is it?" optional error={errors.owner?.message}>
              <Input placeholder="Pick one below or type a name" {...register("owner")} />
            </Field>
            <div role="group" aria-label="Whose is it" className="-mt-1 flex flex-wrap gap-1.5">
              {ownerSuggestions.map((name) => (
                <Button
                  key={name}
                  variant={values.owner === name ? "primary" : "secondary"}
                  aria-pressed={values.owner === name}
                  className="h-7 px-2.5 text-2xs"
                  onClick={() => setValue("owner", values.owner === name ? "" : name, { shouldValidate: true })}
                >
                  {name}
                </Button>
              ))}
            </div>
          </FormGrid>
        )}

        {step === 1 && (
          <FormGrid>
            {!holding && (
              <FormRow>
                <Field label="Invested so far" optional hint="Becomes the first entry in its ledger." error={errors.investedSoFar?.message}>
                  <AffixInput prefix="₹" type="number" min="0.01" step="0.01" inputMode="decimal" invalid={!!errors.investedSoFar} {...register("investedSoFar")} />
                </Field>
                <Field label="Worth today" optional hint="From your statement. You can update it any time." error={errors.currentValue?.message}>
                  <AffixInput prefix="₹" type="number" min="0" step="0.01" inputMode="decimal" invalid={!!errors.currentValue} {...register("currentValue")} />
                </Field>
              </FormRow>
            )}
            <FormRow>
              <Field label="Interest rate" optional={!termLike} hint={termLike ? "Per year, as on the certificate." : undefined} error={errors.interestRate?.message}>
                <AffixInput suffix="%" type="number" min="0" max="100" step="0.01" inputMode="decimal" invalid={!!errors.interestRate} {...register("interestRate")} />
              </Field>
              <Field label="Started on" optional error={errors.startDate?.message}>
                <Input type="date" {...register("startDate")} />
              </Field>
            </FormRow>
            <Field label="Matures on" optional error={errors.maturityDate?.message}>
              <Input type="date" invalid={!!errors.maturityDate} {...register("maturityDate")} />
            </Field>
          </FormGrid>
        )}

        {step === 2 && (
          <FormGrid>
            <p className="text-2xs text-muted-foreground">
              For a SIP, recurring deposit, PPF deposit or chit instalment. Leave empty if there is none.
            </p>
            <FormRow>
              <Field label="Instalment" optional error={errors.contribution?.message}>
                <AffixInput prefix="₹" type="number" min="0.01" step="0.01" inputMode="decimal" invalid={!!errors.contribution} {...register("contribution")} />
              </Field>
              <Field label="How often" optional error={errors.contributionFrequency?.message}>
                <FormSelect invalid={!!errors.contributionFrequency} {...register("contributionFrequency")}>
                  <option value="">Select</option>
                  {contributionFrequencies.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </FormSelect>
              </Field>
            </FormRow>
            {(values.contribution || values.contributionFrequency) && (
              <Field label="Next instalment on" required error={errors.nextContributionDate?.message}>
                <Input type="date" invalid={!!errors.nextContributionDate} {...register("nextContributionDate")} />
              </Field>
            )}
            <CheckTile
              title="Instalment reminder"
              description="Remind me before an instalment is due."
              checked={values.reminderEnabled}
              onChange={(checked) => setValue("reminderEnabled", checked)}
              className="self-stretch"
            />
            <Field label="Notes" optional error={errors.notes?.message}>
              <Textarea placeholder="Nominee, lock-in, exit load..." {...register("notes")} />
            </Field>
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
            {pending ? "Saving..." : holding ? "Save changes" : "Save investment"}
          </Button>
        )}
      </DialogFooter>
    </FormModal>
  );
}
