"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { useForm, useWatch, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Check } from "lucide-react";
import { Button } from "@/shared/ui/primitives";
import { AttachFiles } from "@/shared/ui/AttachFiles";
import { toast } from "@/shared/ui/toast";
import { FormModal } from "@/shared/ui/FormModal";
import { DialogFooter } from "@/shared/ui/dialog";
import { AffixInput, Field, FormGrid, FormRow, FormSelect, Input, Textarea } from "@/shared/ui/form";
import { ApiError } from "@/shared/lib/api/types";
import { formatCurrency, formatDate, todayISO } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { loanTypes } from "../constants";
import { useCreateLoan, useUpdateLoan } from "../hooks";
import {
  addMonthsISO,
  emisDueBefore,
  emisToRepay,
  interestForLastEmi,
  lastEmiFor,
  linkedTerms,
  owedAfter,
  type LinkedField,
} from "../loanMath";
import type { Loan, LoanInput } from "../types";

const money = /^\d+(\.\d{1,2})?$/;
const isMoney = (value: string) => money.test(value) && Number(value) > 0;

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
    // Step 1: which loan
    name: z.string().trim().min(1, "Enter a loan name.").max(120, "Keep it under 120 characters."),
    lender: z.string().trim().min(1, "Enter a lender.").max(120, "Keep it under 120 characters."),
    type: z.string().min(1, "Select a loan type."),
    loanNumber: z.string().trim().max(50, "Keep it under 50 characters."),
    // Step 2: terms
    loanAmount: required("amount borrowed"),
    serviceCharge: optional,
    totalInterest: optional,
    interestRate: z
      .string()
      .refine((value) => value === "" || (Number(value) >= 0 && Number(value) <= 100), "Enter a rate between 0 and 100."),
    emiAmount: required("monthly EMI"),
    tenureMonths: z
      .string()
      .min(1, "Enter the tenure in months.")
      .refine((value) => /^\d+$/.test(value), "Enter whole months, e.g. 60 for 5 years.")
      .refine((value) => Number(value) >= 1 && Number(value) <= 480, "Enter between 1 and 480 months (40 years)."),
    lastEmiAmount: optional,
    // Step 3: where the loan is today
    stage: z.enum(["new", "running"]),
    firstEmiDate: z.string().min(1, "Choose the date of the first EMI."),
    checkStatement: z.boolean(),
    statementBalance: z.string(),
    extraUse: z.enum(["advance", "prepay_same", "prepay_lower"]),
    currentEmi: z.string(),
    missedEmis: z.string(),
    // Step 4: optional extras
    startDate: z.string(),
    notes: z.string().max(2000, "Keep it under 2000 characters."),
  })
  .superRefine((values, ctx) => {
    const issue = (path: FieldPath<Values>, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    const total = totalOf(values);
    const emi = Number(values.emiAmount);
    const tenure = Number(values.tenureMonths);
    const last = Number(values.lastEmiAmount);
    if (values.lastEmiAmount !== "" && emi > 0 && !(last > 0 && last < 2 * emi)) {
      issue("lastEmiAmount", "The last EMI must be more than zero and less than twice the monthly EMI.");
    }
    const today = todayISO();
    const first = values.firstEmiDate;
    if (first && values.stage === "new" && first < today) {
      issue("firstEmiDate", "This date has passed. Choose “Already paying” if EMIs have started.");
    }
    if (first && values.stage === "running") {
      if (first >= today) issue("firstEmiDate", "This is still to come. Choose “Just taken” instead.");
      else if (emisDueBefore(first, today, tenure) >= tenure) {
        issue("firstEmiDate", "Every EMI date has passed, so this loan is already repaid.");
      }
    }
    if (values.stage === "running" && values.checkStatement) {
      if (!isMoney(values.statementBalance)) issue("statementBalance", "Enter what your statement says is left.");
      else if (Number(values.statementBalance) > total) {
        issue("statementBalance", "This is more than the total to repay.");
      }
      const plan = planOf(values, today);
      if (plan?.adjust === "lower" && values.extraUse === "prepay_lower") {
        if (!isMoney(values.currentEmi)) issue("currentEmi", "Enter your EMI now.");
        else if (Number(values.currentEmi) >= emi) issue("currentEmi", "It should be lower than the original EMI.");
      }
      if (plan?.adjust === "higher") {
        const missed = Number(values.missedEmis);
        if (!/^\d+$/.test(values.missedEmis) || missed > plan.duePaid) {
          issue("missedEmis", `Enter a whole number up to ${plan.duePaid}.`);
        }
      }
    }
    if (values.startDate && first && values.startDate > first) {
      issue("startDate", "The loan cannot start after its first EMI.");
    }
  });

type Values = z.infer<typeof schema>;
type ExtraUse = Values["extraUse"];

const STEPS: { title: string; fields: FieldPath<Values>[] }[] = [
  { title: "Which loan?", fields: ["name", "lender", "type", "loanNumber"] },
  {
    title: "Loan terms",
    fields: ["loanAmount", "serviceCharge", "totalInterest", "interestRate", "emiAmount", "tenureMonths", "lastEmiAmount"],
  },
  {
    title: "Where are you now?",
    fields: ["stage", "firstEmiDate", "statementBalance", "extraUse", "currentEmi", "missedEmis"],
  },
  { title: "Review", fields: ["startDate", "notes"] },
];
const stepOf = (field: string) => STEPS.findIndex((step) => (step.fields as string[]).includes(field));
/** Server fields the form asks for differently. */
const SERVER_FIELD: Record<string, FieldPath<Values>> = {
  nextDueDate: "firstEmiDate",
  installmentsPaid: "firstEmiDate",
  outstandingAmount: "statementBalance",
};

/** The three linked terms and the form field each lives in. */
const LINKED = { emi: "emiAmount", rate: "interestRate", interest: "totalInterest" } as const;
const LINKED_FIELDS = Object.keys(LINKED) as LinkedField[];
/** Changing these recalculates the linked terms from the one typed last. */
const RECALCULATE_ON = new Set(["loanAmount", "serviceCharge", "tenureMonths"]);

const amountInput = { prefix: "₹", type: "number", min: "0", step: "0.01", inputMode: "decimal" } as const;

const totalOf = (values: Pick<Values, "loanAmount" | "serviceCharge" | "totalInterest">) =>
  Number(values.loanAmount || 0) + Number(values.serviceCharge || 0) + Number(values.totalInterest || 0);

interface Plan {
  emi: number;
  /** Extra money went towards EMIs ahead (not a prepayment). */
  advance: boolean;
  /** Paid towards the next EMI already, so it is this much smaller. */
  credit: number;
  /** EMI dates already passed. */
  duePaid: number;
  /** EMIs to list as paid (dates passed, plus any paid in advance, less any missed). */
  paid: number;
  outstanding: number;
  /** What the dates alone say is left. */
  expected: number;
  /** How the statement balance compares with `expected`. */
  adjust: "none" | "lower" | "higher";
  nextDue: string;
  emisLeft: number;
  endDate: string;
  startDate: string;
}

/** Everything the server needs, worked out from the answers. Null until the terms and date are usable. */
function planOf(values: Values, today: string): Plan | null {
  const total = totalOf(values);
  const tenure = Number(values.tenureMonths);
  let emi = Number(values.emiAmount);
  const first = values.firstEmiDate;
  if (!(total > 0) || !(emi > 0) || !Number.isInteger(tenure) || tenure < 1 || !first) return null;
  const duePaid = values.stage === "running" ? emisDueBefore(first, today, tenure) : 0;
  if (duePaid >= tenure) return null;
  const expected = duePaid > 0 ? (owedAfter(total, emi, tenure, duePaid) ?? total) : total;
  const statement = values.stage === "running" && values.checkStatement && isMoney(values.statementBalance)
    ? Number(values.statementBalance)
    : null;
  let paid = duePaid;
  let outstanding = expected;
  let adjust: Plan["adjust"] = "none";
  if (statement !== null && Math.abs(statement - expected) >= 1) {
    outstanding = statement;
    adjust = statement < expected ? "lower" : "higher";
    if (adjust === "lower" && values.extraUse === "advance") {
      // Whole EMIs paid ahead; any leftover is taken off the next EMI.
      paid = Math.min(tenure - 1, duePaid + Math.floor((expected - statement) / emi + 1e-9));
    } else if (adjust === "lower" && values.extraUse === "prepay_lower" && isMoney(values.currentEmi)) {
      emi = Number(values.currentEmi);
    } else if (adjust === "higher") {
      paid = Math.max(0, duePaid - (Number(values.missedEmis) || 0));
    }
  }
  const last = lastEmiFor(total, emi, tenure);
  const advance = adjust === "lower" && values.extraUse === "advance";
  const credit = advance ? Math.round((total - outstanding - emi * paid) * 100) / 100 : 0;
  // With credit the next EMI is smaller, then the plan continues.
  const emisLeft = credit >= 1 ? 1 + emisToRepay(outstanding - (emi - credit), emi, last) : emisToRepay(outstanding, emi, last);
  return {
    emi,
    advance,
    credit,
    duePaid,
    paid,
    outstanding,
    expected,
    adjust,
    nextDue: addMonthsISO(first, paid),
    emisLeft,
    endDate: addMonthsISO(first, paid + emisLeft - 1),
    startDate: values.startDate || addMonthsISO(first, -1),
  };
}

const text = (value: number | null | undefined) => (value ? String(value) : "");

/** The loan's current values, for correcting its terms before any payment is recorded. */
function valuesOf(loan: Loan): Values {
  const today = todayISO();
  const tenure = loan.tenureMonths ?? 0;
  // Installments are numbered over the whole loan, so the ones before the next are the paid ones.
  const paidStored = Math.max(0, (loan.nextInstallmentNumber ?? 1) - 1);
  const firstEmiDate = loan.nextDueDate ? addMonthsISO(loan.nextDueDate, -paidStored) : loan.startDate;
  const stage = firstEmiDate < today ? "running" : "new";
  const duePaid = stage === "running" ? emisDueBefore(firstEmiDate, today, tenure) : 0;
  const expected = duePaid > 0 ? (owedAfter(loan.totalPayable, loan.emiAmount, tenure, duePaid) ?? 0) : loan.totalPayable;
  const differs = stage === "running" && Math.abs(loan.outstandingAmount - expected) >= 1;
  return {
    name: loan.name,
    lender: loan.lender,
    type: loan.type,
    loanNumber: loan.loanNumber,
    loanAmount: String(loan.loanAmount),
    serviceCharge: text(loan.serviceCharge),
    totalInterest: text(loan.totalInterest),
    interestRate: loan.interestRate === null ? "" : String(loan.interestRate),
    emiAmount: String(loan.emiAmount),
    tenureMonths: text(loan.tenureMonths),
    lastEmiAmount: text(lastEmiFor(loan.totalPayable, loan.emiAmount, tenure)),
    stage,
    firstEmiDate,
    checkStatement: differs,
    statementBalance: differs ? String(loan.outstandingAmount) : "",
    extraUse: paidStored > duePaid ? "advance" : "prepay_same",
    currentEmi: "",
    missedEmis: differs && loan.outstandingAmount > expected ? String(Math.max(0, duePaid - paidStored)) : "0",
    startDate: loan.startDate,
    notes: loan.notes,
  };
}

const EMPTY: Values = {
  name: "",
  lender: "",
  type: "",
  loanNumber: "",
  loanAmount: "",
  serviceCharge: "",
  totalInterest: "",
  interestRate: "",
  emiAmount: "",
  tenureMonths: "",
  lastEmiAmount: "",
  stage: "new",
  firstEmiDate: "",
  checkStatement: false,
  statementBalance: "",
  extraUse: "advance",
  currentEmi: "",
  missedEmis: "0",
  startDate: "",
  notes: "",
};

const EXTRA_USES: { value: ExtraUse; title: string; detail: (plan: Plan) => string }[] = [
  {
    value: "advance",
    title: "Paid EMIs in advance",
    detail: (plan) => {
      const ahead = plan.paid - plan.duePaid;
      return (
        `Covers ${ahead} EMI${ahead === 1 ? "" : "s"}; the next EMI moves to ${formatDate(plan.nextDue)}.` +
        (plan.credit >= 1
          ? ` The other ${formatCurrency(plan.credit)} goes towards it, so it is ${formatCurrency(plan.emi - plan.credit)}.`
          : "")
      );
    },
  },
  {
    value: "prepay_same",
    title: "Prepaid, same EMI",
    detail: (plan) => `The loan ends sooner, on ${formatDate(plan.endDate)}.`,
  },
  { value: "prepay_lower", title: "Prepaid, my EMI went down", detail: () => "Enter your EMI now." },
];

/**
 * Adds a loan in four short steps, or with `loan` corrects one that has no payments yet (the
 * server rebuilds its schedule). Once a payment is recorded, `EditLoanModal` edits the details.
 */
export function AddLoanModal({
  loan,
  onClose,
  onSaved,
  attachFiles,
}: {
  loan?: Loan;
  onClose: () => void;
  onSaved: (loan: Loan) => void;
  /** Uploads files for a new loan; returns the names that failed. Supplied by the page route. */
  attachFiles?: (loanId: string, files: File[]) => Promise<string[]>;
}) {
  const create = useCreateLoan();
  const update = useUpdateLoan();
  const [files, setFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const saving = create.isPending || update.isPending || uploading;
  // Correcting starts at the terms: the name and lender are in "Edit details" too.
  const [step, setStep] = useState(loan ? 1 : 0);
  const [showFees, setShowFees] = useState(!!loan?.serviceCharge);
  const [fineTune, setFineTune] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    control,
    getValues,
    setValue,
    trigger,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: loan ? valuesOf(loan) : EMPTY });
  const values = useWatch({ control }) as Values;
  const total = totalOf(values);
  const lastEmi = lastEmiFor(total, Number(values.emiAmount), Number(values.tenureMonths));
  const plan = planOf(values, todayISO());

  // EMI, interest rate and total interest are linked: typing one fills in the other two. The one
  // typed last is remembered, so a change to the amount or tenure recalculates from it.
  const [lastTyped, setLastTyped] = useState<LinkedField | null>(null);
  const fill = (source: LinkedField) => {
    const current = getValues();
    const raw = current[LINKED[source]];
    if (raw === "") return;
    const principal = Number(current.loanAmount || 0) + Number(current.serviceCharge || 0);
    const terms = linkedTerms(source, Number(raw), principal, Number(current.tenureMonths));
    if (!terms) return;
    for (const field of LINKED_FIELDS) {
      if (field === source) continue;
      const value = terms[field];
      setValue(LINKED[field], value === null ? "" : String(value), { shouldValidate: true, shouldDirty: true });
    }
  };
  // The last EMI is what the other EMIs leave of the total, so it follows every change to the terms.
  const fillLastEmi = () => {
    const current = getValues();
    const last = lastEmiFor(totalOf(current), Number(current.emiAmount), Number(current.tenureMonths));
    setValue("lastEmiAmount", last === null ? "" : String(last), { shouldValidate: true });
  };
  // Typing the last EMI instead changes the total interest to match (the EMI and rate stay).
  const fillInterestFromLastEmi = () => {
    const current = getValues();
    if (current.lastEmiAmount === "") return;
    const principal = Number(current.loanAmount || 0) + Number(current.serviceCharge || 0);
    const interest = interestForLastEmi(
      principal,
      Number(current.emiAmount),
      Number(current.tenureMonths),
      Number(current.lastEmiAmount),
    );
    if (interest !== null) setValue("totalInterest", String(interest), { shouldValidate: true, shouldDirty: true });
  };
  // Listens on the wrapper (changes bubble up), not through `register`, which keeps the handler from
  // the first render and so would never see which field was typed last.
  const onFieldChange = (event: ChangeEvent<HTMLDivElement>) => {
    const name = (event.target as HTMLInputElement).name;
    const source = LINKED_FIELDS.find((field) => LINKED[field] === name);
    if (name === "lastEmiAmount") {
      fillInterestFromLastEmi();
    } else if (source) {
      setLastTyped(source);
      fill(source);
      fillLastEmi();
    } else if (RECALCULATE_ON.has(name)) {
      const current = getValues();
      const from = lastTyped ?? LINKED_FIELDS.find((field) => current[LINKED[field]] !== "");
      if (from) fill(from);
      fillLastEmi();
    }
  };

  const next = async () => {
    if (await trigger(STEPS[step].fields)) setStep(step + 1);
  };

  const save = (form: Values) => {
    const result = planOf(form, todayISO());
    if (!result) return;
    const terms = {
      loanNumber: form.loanNumber,
      name: form.name,
      lender: form.lender,
      type: form.type,
      loanAmount: Number(form.loanAmount),
      emiAmount: result.emi,
      tenureMonths: Number(form.tenureMonths),
      startDate: result.startDate,
      nextDueDate: result.nextDue,
      installmentsPaid: result.paid,
      paidInAdvance: result.advance,
      notes: form.notes,
    } satisfies Partial<LoanInput>;
    const unchangedTotal = result.paid === 0 && result.outstanding === totalOf(form);
    const options = { onSuccess: onSaved, onError: showServerErrors };
    if (loan) {
      // A blank optional amount is zero here (left out it would mean "keep the old value").
      update.mutate(
        {
          id: loan.id,
          edit: {
            ...terms,
            serviceCharge: Number(form.serviceCharge || 0),
            totalInterest: Number(form.totalInterest || 0),
            interestRate: form.interestRate === "" ? null : Number(form.interestRate),
            outstandingAmount: unchangedTotal ? null : result.outstanding,
          },
        },
        options,
      );
      return;
    }
    create.mutate(
      {
        ...terms,
        serviceCharge: form.serviceCharge === "" ? undefined : Number(form.serviceCharge),
        totalInterest: form.totalInterest === "" ? undefined : Number(form.totalInterest),
        interestRate: form.interestRate === "" ? undefined : Number(form.interestRate),
        outstandingAmount: unchangedTotal ? undefined : result.outstanding,
      },
      {
        onError: showServerErrors,
        onSuccess: async (saved) => {
          if (files.length && attachFiles) {
            setUploading(true);
            const failed = await attachFiles(saved.id, files);
            if (failed.length) {
              toast.error(`Loan saved, but these files didn't upload: ${failed.join(", ")}. Open the loan and use Add document.`);
            }
          }
          onSaved(saved);
        },
      },
    );
  };
  // Put each server error on the field the user filled in, and go back to its step.
  const showServerErrors = (error: unknown) => {
    let earliest: number | null = null;
    if (error instanceof ApiError && error.details) {
      for (const [key, messages] of Object.entries(error.details)) {
        const field = SERVER_FIELD[key] ?? (key as FieldPath<Values>);
        const index = stepOf(field);
        if (index < 0 || !messages[0]) continue;
        if (field === "statementBalance") setValue("checkStatement", true);
        setError(field, { message: messages[0] });
        earliest = earliest === null ? index : Math.min(earliest, index);
      }
    }
    if (earliest !== null) setStep(earliest);
    else setError("root", { message: error instanceof Error && error.message ? error.message : "Couldn't save the loan." });
  };
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (step < STEPS.length - 1) void next();
    else void handleSubmit(save)(event);
  };

  const tenure = Number(values.tenureMonths);
  const emiCount =
    lastEmi === null && total > 0 && Number(values.emiAmount) > 0 && Number.isInteger(tenure) && tenure > 0
      ? Math.ceil(total / Number(values.emiAmount))
      : null;

  return (
    <FormModal
      title={loan ? "Fix loan terms" : "Add loan"}
      subtitle={
        loan
          ? "Correct anything until the first payment is recorded. The schedule is rebuilt when you save."
          : "Four short steps. Have your loan papers or latest statement handy."
      }
      onSubmit={onSubmit}
      onClose={onClose}
    >
      <div className="mb-4 grid gap-2">
        <div className="flex gap-1.5" aria-hidden>
          {STEPS.map((item, index) => (
            <span
              key={item.title}
              className={cn("h-1 flex-1 rounded-full", index <= step ? "bg-primary-accent" : "bg-muted")}
            />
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
                    {[...new Set([...(loan ? [loan.type] : []), ...loanTypes])].map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </FormSelect>
                </Field>
                <Field label="Loan number" optional error={errors.loanNumber?.message}>
                  <Input invalid={!!errors.loanNumber} placeholder="Account or agreement number" {...register("loanNumber")} />
                </Field>
              </FormRow>
            </>
          )}

          {step === 1 && (
            <>
              <FormRow>
                <Field label="Amount borrowed" required error={errors.loanAmount?.message}>
                  <AffixInput {...amountInput} invalid={!!errors.loanAmount} placeholder="0" {...register("loanAmount")} />
                </Field>
                <Field label="Tenure" required error={errors.tenureMonths?.message}>
                  <AffixInput
                    suffix="months"
                    type="number"
                    min="1"
                    max="480"
                    step="1"
                    inputMode="numeric"
                    invalid={!!errors.tenureMonths}
                    placeholder="e.g. 60"
                    {...register("tenureMonths")}
                  />
                </Field>
              </FormRow>
              {showFees ? (
                <Field label="Processing / service charge" optional error={errors.serviceCharge?.message}>
                  <AffixInput {...amountInput} invalid={!!errors.serviceCharge} placeholder="0" {...register("serviceCharge")} />
                </Field>
              ) : (
                <LinkButton onClick={() => setShowFees(true)}>+ Add processing fee</LinkButton>
              )}
              <FormRow>
                <Field label="Monthly EMI" required error={errors.emiAmount?.message}>
                  <AffixInput {...amountInput} invalid={!!errors.emiAmount} placeholder="0" {...register("emiAmount")} />
                </Field>
                <Field label="Interest rate (p.a.)" optional error={errors.interestRate?.message}>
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
                Enter the EMI <em>or</em> the rate: the other fills in. Total to repay:{" "}
                <strong className="text-foreground">{formatCurrency(total)}</strong>
                {Number(values.totalInterest) > 0 && <> (incl. {formatCurrency(Number(values.totalInterest))} interest)</>}.
              </p>
              {emiCount !== null && (
                <p role="status" className="rounded-sm bg-warning-soft px-3 py-2.25 text-xs text-warning">
                  At this EMI, {formatCurrency(total)} takes {emiCount} EMIs, not {tenure}. Check the amounts against your
                  loan papers.
                </p>
              )}
              {fineTune || errors.totalInterest || errors.lastEmiAmount ? (
                <FormRow>
                  <Field label="Total interest" optional error={errors.totalInterest?.message}>
                    <AffixInput {...amountInput} invalid={!!errors.totalInterest} placeholder="0" {...register("totalInterest")} />
                  </Field>
                  <Field
                    label="Last EMI"
                    optional
                    error={errors.lastEmiAmount?.message}
                    hint="Lenders often make it a little different."
                  >
                    <AffixInput {...amountInput} invalid={!!errors.lastEmiAmount} placeholder="Same as the EMI" {...register("lastEmiAmount")} />
                  </Field>
                </FormRow>
              ) : (
                <LinkButton onClick={() => setFineTune(true)}>
                  Fine-tune to match papers (total interest, last EMI
                  {lastEmi !== null && lastEmi !== Number(values.emiAmount) ? `: ${formatCurrency(lastEmi)}` : ""}) ›
                </LinkButton>
              )}
            </>
          )}

          {step === 2 && (
            <>
              <div role="radiogroup" aria-label="Where is the loan now" className="grid grid-cols-2 gap-2.25">
                {(
                  [
                    ["new", "Just taken", "The first EMI is still to come."],
                    ["running", "Already paying", "Some EMIs are behind me."],
                  ] as const
                ).map(([value, title, detail]) => (
                  <label
                    key={value}
                    className={cn(
                      "flex cursor-pointer items-start gap-2.25 rounded-md border border-border p-2.75 text-xs",
                      values.stage === value && "border-primary-accent bg-primary-soft",
                    )}
                  >
                    <input type="radio" value={value} className="mt-0.5" {...register("stage")} />
                    <span className="grid gap-0.5">
                      <strong>{title}</strong>
                      <small className="text-subtle-foreground">{detail}</small>
                    </span>
                  </label>
                ))}
              </div>
              <Field
                label={values.stage === "new" ? "First EMI date" : "When was your first EMI?"}
                required
                error={errors.firstEmiDate?.message}
                hint="EMIs fall due on this day every month."
              >
                <Input type="date" invalid={!!errors.firstEmiDate} {...register("firstEmiDate")} />
              </Field>

              {values.stage === "running" && plan && (
                <>
                  <p className="flex gap-2 rounded-sm bg-success-soft px-3 py-2.25 text-xs text-success">
                    <Check size="0.875rem" className="mt-0.5 shrink-0" />
                    <span>
                      <strong>
                        {plan.paid} EMI{plan.paid === 1 ? "" : "s"} paid
                      </strong>{" "}
                      · {formatCurrency(plan.outstanding)} left · Next: #{plan.paid + 1} on {formatDate(plan.nextDue)} ·
                      Ends {formatDate(plan.endDate)}
                    </span>
                  </p>
                  {values.checkStatement ? (
                    <StatementCheck plan={plan} values={values} errors={errors} register={register} />
                  ) : (
                    <LinkButton onClick={() => setValue("checkStatement", true)}>Doesn&apos;t match my statement?</LinkButton>
                  )}
                </>
              )}
            </>
          )}

          {step === 3 && plan && (
            <>
              <dl className="grid gap-0 rounded-md border border-border text-xs">
                {(
                  [
                    ["Loan", `${values.name} · ${values.lender}`],
                    ["Total to repay", formatCurrency(total)],
                    [
                      "EMI",
                      `${formatCurrency(plan.emi)} × ${values.tenureMonths} months` +
                        (lastEmi !== null && lastEmi !== plan.emi ? ` (last ${formatCurrency(lastEmi)})` : ""),
                    ],
                    ["EMIs paid", `${plan.paid}`],
                    ["Still to repay", formatCurrency(plan.outstanding)],
                    [
                      "Next EMI",
                      `#${plan.paid + 1} on ${formatDate(plan.nextDue)}` +
                        (plan.credit >= 1 ? ` (${formatCurrency(plan.emi - plan.credit)})` : ""),
                    ],
                    ["Last EMI on", formatDate(plan.endDate)],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-3 border-b border-border px-3 py-2 last:border-b-0">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="text-right font-medium">{value}</dd>
                  </div>
                ))}
              </dl>
              <details className="text-xs" open={!!errors.startDate}>
                <summary className="cursor-pointer text-primary-accent">More details (optional)</summary>
                <div className="mt-3 grid gap-3">
                  <Field
                    label="Loan start date"
                    optional
                    error={errors.startDate?.message}
                    hint={`When the money was disbursed. Blank means ${formatDate(addMonthsISO(values.firstEmiDate, -1))}, a month before the first EMI.`}
                  >
                    <Input type="date" invalid={!!errors.startDate} {...register("startDate")} />
                  </Field>
                  <Field label="Notes" optional error={errors.notes?.message}>
                    <Textarea placeholder="Add any helpful context..." {...register("notes")} />
                  </Field>
                </div>
              </details>
              {!loan && attachFiles && (
                <Field label="Documents" optional hint="Agreement, sanction letter or statements. They are also saved under Documents.">
                  <AttachFiles files={files} onChange={setFiles} disabled={saving} />
                </Field>
              )}
              <p className="text-3xs text-subtle-foreground">
                The amounts can be corrected until the first payment is recorded. After that, payments are how the
                balance changes.
              </p>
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
          <Button type="submit" disabled={saving || !plan}>
            {saving ? "Saving..." : loan ? "Save changes" : "Save loan"}
          </Button>
        )}
      </DialogFooter>
    </FormModal>
  );
}

function LinkButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="justify-self-start text-xs text-primary-accent hover:underline">
      {children}
    </button>
  );
}

/** The statement balance, and when it differs from what the dates say, how that happened. */
function StatementCheck({
  plan,
  values,
  errors,
  register,
}: {
  plan: Plan;
  values: Values;
  errors: ReturnType<typeof useForm<Values>>["formState"]["errors"];
  register: ReturnType<typeof useForm<Values>>["register"];
}) {
  const difference = Math.abs(plan.expected - Number(values.statementBalance));
  return (
    <div className="grid gap-3 rounded-md border border-border p-3">
      <Field
        label="Still to repay, as per your statement"
        required
        error={errors.statementBalance?.message}
        hint={`The dates alone give ${formatCurrency(plan.expected)}.`}
      >
        <AffixInput {...amountInput} invalid={!!errors.statementBalance} placeholder="0" {...register("statementBalance")} />
      </Field>
      {plan.adjust === "lower" && (
        <>
          <p className="text-xs text-muted-foreground">
            You&apos;ve paid {formatCurrency(difference)} more than {plan.duePaid} EMIs. How did your lender use it?
          </p>
          <div role="radiogroup" aria-label="How the extra was used" className="grid gap-1.75">
            {EXTRA_USES.map((option) => (
              <label
                key={option.value}
                className={cn(
                  "flex cursor-pointer items-start gap-2.25 rounded-md border border-border p-2.5 text-xs",
                  values.extraUse === option.value && "border-primary-accent bg-primary-soft",
                )}
              >
                <input type="radio" value={option.value} className="mt-0.5" {...register("extraUse")} />
                <span className="grid gap-0.5">
                  <strong>{option.title}</strong>
                  {values.extraUse === option.value && <small className="text-subtle-foreground">{option.detail(plan)}</small>}
                </span>
              </label>
            ))}
          </div>
          {values.extraUse === "prepay_lower" && (
            <Field label="Your EMI now" required error={errors.currentEmi?.message}>
              <AffixInput {...amountInput} invalid={!!errors.currentEmi} placeholder="0" {...register("currentEmi")} />
            </Field>
          )}
        </>
      )}
      {plan.adjust === "higher" && (
        <Field
          label="EMIs missed"
          required
          error={errors.missedEmis?.message}
          hint={`You owe ${formatCurrency(difference)} more than ${plan.duePaid} EMIs leave. Missed EMIs show as overdue.`}
        >
          <Input type="number" min="0" step="1" inputMode="numeric" invalid={!!errors.missedEmis} {...register("missedEmis")} />
        </Field>
      )}
    </div>
  );
}
