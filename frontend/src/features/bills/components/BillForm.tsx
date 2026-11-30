"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/shared/ui/primitives";
import { FormModal } from "@/shared/ui/FormModal";
import { DialogFooter } from "@/shared/ui/dialog";
import {
  AffixInput,
  CheckTile,
  Field,
  FormGrid,
  FormRow,
  FormSelect,
  Input,
  Textarea,
} from "@/shared/ui/form";
import type { NewBill } from "../api";
import { billCategories, billFrequencies, paymentAccounts, paymentMethods, type Bill } from "../data";

const required = ["name", "payee", "category", "amount", "dueISO", "frequency"] as const;

/** Add / edit form. Pass `bill` to edit; omit it to add. */
export function BillForm({
  bill,
  onClose,
  onSave,
}: {
  bill?: Bill;
  onClose: () => void;
  onSave: (input: NewBill) => void;
}) {
  const [submitted, setSubmitted] = useState(false);
  const [values, setValues] = useState({
    name: bill?.name ?? "",
    payee: bill?.payee ?? "",
    category: bill?.category ?? "",
    amount: bill ? String(bill.amount) : "",
    dueISO: bill?.dueISO ?? "",
    frequency: bill?.frequency ?? "",
    payment: bill?.payment ?? "",
    account: bill?.account ?? "",
    reminder: bill?.reminder ?? true,
    notes: bill?.notes ?? "",
  });
  const set = <K extends keyof typeof values>(key: K, value: (typeof values)[K]) =>
    setValues((current) => ({ ...current, [key]: value }));
  const invalid = (key: (typeof required)[number]) => submitted && !values[key];
  const incomplete = submitted && required.some((key) => !values[key]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (required.some((key) => !values[key]) || Number(values.amount) <= 0) return;
    onSave({
      name: values.name.trim(),
      payee: values.payee.trim(),
      category: values.category,
      amount: Number(values.amount),
      dueISO: values.dueISO,
      frequency: values.frequency,
      payment: values.payment || "Other",
      account: values.account || "Not specified",
      reminder: values.reminder,
      notes: values.notes.trim() || "No notes added.",
    });
  };

  return (
    <FormModal
      title={bill ? "Edit bill" : "Add bill"}
      subtitle={
        bill
          ? "Update bill details and payment preferences."
          : "Add a bill to track its due date and payment status."
      }
      onSubmit={submit}
      onClose={onClose}
    >
      <FormGrid>
        <FormRow>
          <Field label="Bill name" required error={invalid("name") && "Enter a bill name."}>
            <Input
              invalid={invalid("name")}
              value={values.name}
              onChange={(event) => set("name", event.target.value)}
              placeholder="e.g. Electricity Bill"
            />
          </Field>
          <Field label="Payee / Provider" required error={invalid("payee") && "Enter a payee."}>
            <Input
              invalid={invalid("payee")}
              value={values.payee}
              onChange={(event) => set("payee", event.target.value)}
              placeholder="e.g. Tata Power"
            />
          </Field>
        </FormRow>
        <FormRow>
          <Field label="Category" required error={invalid("category") && "Select a category."}>
            <FormSelect
              invalid={invalid("category")}
              value={values.category}
              onChange={(event) => set("category", event.target.value)}
            >
              <option value="">Select category</option>
              {billCategories.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </FormSelect>
          </Field>
          <Field label="Amount in INR" required error={invalid("amount") && "Enter an amount."}>
            <AffixInput
              prefix="₹"
              type="number"
              min="1"
              inputMode="decimal"
              invalid={invalid("amount")}
              value={values.amount}
              onChange={(event) => set("amount", event.target.value)}
              placeholder="0.00"
            />
          </Field>
        </FormRow>
        <FormRow>
          <Field label="Due date" required error={invalid("dueISO") && "Pick a due date."}>
            <Input
              type="date"
              invalid={invalid("dueISO")}
              value={values.dueISO}
              onChange={(event) => set("dueISO", event.target.value)}
            />
          </Field>
          <Field label="Billing frequency" required error={invalid("frequency") && "Select a frequency."}>
            <FormSelect
              invalid={invalid("frequency")}
              value={values.frequency}
              onChange={(event) => set("frequency", event.target.value)}
            >
              <option value="">Select frequency</option>
              {billFrequencies.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </FormSelect>
          </Field>
        </FormRow>
        <FormRow>
          <Field label="Payment method" optional>
            <FormSelect value={values.payment} onChange={(event) => set("payment", event.target.value)}>
              <option value="">Select method</option>
              {paymentMethods.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </FormSelect>
          </Field>
          <Field label="Account" optional>
            <FormSelect value={values.account} onChange={(event) => set("account", event.target.value)}>
              <option value="">Select account</option>
              {paymentAccounts.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </FormSelect>
          </Field>
        </FormRow>
        <CheckTile
          title="Payment reminder"
          description="Notify me before this bill is due."
          checked={values.reminder}
          onChange={(checked) => set("reminder", checked)}
          className="self-stretch"
        />
        <Field label="Notes" optional error={incomplete && "Complete all required fields before saving."}>
          <Textarea
            value={values.notes}
            onChange={(event) => set("notes", event.target.value)}
            placeholder="Add reference numbers or helpful context..."
          />
        </Field>
      </FormGrid>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit">{bill ? "Save changes" : "Save bill"}</Button>
      </DialogFooter>
    </FormModal>
  );
}
