import type { HoldingStatus, TransactionKind } from "./types";

export const holdingKinds = [
  "Mutual fund",
  "Stock",
  "ETF",
  "Fixed deposit",
  "Recurring deposit",
  "PPF",
  "EPF",
  "NPS",
  "Bond / SGB",
  "Gold",
  "Chit fund",
  "Real estate",
  "Other",
] as const;

/** Kinds that usually take a repeating instalment. */
export const instalmentKinds: readonly string[] = ["Mutual fund", "Recurring deposit", "PPF", "NPS", "Chit fund", "EPF"];
/** Kinds with an interest rate and a maturity date. */
export const termKinds: readonly string[] = ["Fixed deposit", "Recurring deposit", "PPF", "Bond / SGB", "Chit fund"];

export const contributionFrequencies = ["Monthly", "Quarterly", "Half-yearly", "Yearly"] as const;
export const holdingStatuses: HoldingStatus[] = ["Active", "Due soon", "Overdue", "Maturing soon", "Matured", "Closed"];
export const ownerSuggestions = ["Self", "Spouse", "Children", "Parents", "Family", "Friend"];

export const transactionKinds: { value: TransactionKind; label: string; hint: string }[] = [
  { value: "Invest", label: "Invested", hint: "Money you put in" },
  { value: "SIP", label: "SIP / instalment", hint: "A repeating contribution" },
  { value: "Income", label: "Dividend / interest", hint: "Earned, paid out to you" },
  { value: "Withdraw", label: "Withdrawn / sold", hint: "Money you took out" },
  { value: "Maturity", label: "Maturity payout", hint: "Paid when it matured" },
];
export const transactionLabel = (kind: string) => transactionKinds.find((item) => item.value === kind)?.label ?? kind;
/** Kinds that bring money back to you rather than put it in. */
export const moneyBack: readonly string[] = ["Withdraw", "Maturity", "Income"];
