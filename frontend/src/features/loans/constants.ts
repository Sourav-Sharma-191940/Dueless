import type { PartPaymentMode, PaymentKind } from "./types";

export const loanTypes = [
  "Home Loan",
  "Personal Loan",
  "Car Loan",
  "Education Loan",
  "Gold Loan",
  "Business Loan",
  "Other",
];

export const paymentMethods = ["Bank transfer", "UPI", "Auto-debit", "Cheque", "Cash"];

export const paymentKinds: { value: PaymentKind; label: string }[] = [
  { value: "EMI", label: "Scheduled EMI" },
  { value: "Part payment", label: "Part payment" },
  { value: "Full prepayment", label: "Close loan" },
];

export const partPaymentModes: { value: PartPaymentMode; title: string; detail: string }[] = [
  { value: "reduce_tenure", title: "Finish sooner", detail: "Keep the same EMI. The loan ends earlier." },
  { value: "reduce_emi", title: "Pay less each month", detail: "Keep the end date. The EMI goes down." },
];
