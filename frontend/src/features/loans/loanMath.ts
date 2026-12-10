/**
 * Loan arithmetic for the add form, using the reducing-balance EMI method Indian lenders use:
 *
 *   EMI = P × r × (1 + r)^n / ((1 + r)^n − 1),   r = annual rate / 12 / 100
 *   total interest = EMI × n − P
 *
 * P is everything borrowed (loan amount + service charge) and n the tenure in months. Given P and
 * n, the EMI, the rate and the total interest each determine the other two. These are the form's
 * suggestions only: the user can overwrite any of them, and the server stores what is submitted.
 */

const MAX_ANNUAL_RATE = 100;

const valid = (principal: number, months: number) =>
  Number.isFinite(principal) && principal > 0 && Number.isInteger(months) && months >= 1;

/** The EMI for `principal` over `months` at `annualRate` percent a year, to the nearest rupee. */
export function emiFromRate(principal: number, annualRate: number, months: number): number | null {
  if (!valid(principal, months) || !Number.isFinite(annualRate) || annualRate < 0 || annualRate > MAX_ANNUAL_RATE) {
    return null;
  }
  if (annualRate === 0) return Math.round(principal / months);
  const r = annualRate / 12 / 100;
  const growth = (1 + r) ** months;
  return Math.round((principal * r * growth) / (growth - 1));
}

/** The annual rate (percent, 2 decimals) at which `emi` repays `principal` in `months`. */
export function rateFromEmi(principal: number, emi: number, months: number): number | null {
  if (!valid(principal, months) || !Number.isFinite(emi) || emi <= 0) return null;
  const repaid = emi * months;
  if (repaid < principal) return null; // this EMI never clears the loan
  if (repaid === principal) return 0;
  const emiAt = (annual: number) => {
    const r = annual / 12 / 100;
    const growth = (1 + r) ** months;
    return (principal * r * growth) / (growth - 1);
  };
  if (emiAt(MAX_ANNUAL_RATE) < emi) return null; // would need more than 100% a year
  // The EMI rises steadily with the rate, so halving the interval converges on the answer.
  let low = 0;
  let high = MAX_ANNUAL_RATE;
  for (let step = 0; step < 60; step += 1) {
    const mid = (low + high) / 2;
    if (emiAt(mid) < emi) low = mid;
    else high = mid;
  }
  return Math.round(((low + high) / 2) * 100) / 100;
}

/** Total interest when `emi` is paid for `months`: everything paid minus what was borrowed. */
export function interestFromEmi(principal: number, emi: number, months: number): number | null {
  if (!valid(principal, months) || !Number.isFinite(emi) || emi <= 0) return null;
  const interest = emi * months - principal;
  return interest < 0 ? null : Math.round(interest * 100) / 100;
}

/** The EMI that repays `principal` plus `totalInterest` over `months`, to the nearest rupee. */
export function emiFromInterest(principal: number, totalInterest: number, months: number): number | null {
  if (!valid(principal, months) || !Number.isFinite(totalInterest) || totalInterest < 0) return null;
  return Math.round((principal + totalInterest) / months);
}

export type LinkedField = "emi" | "rate" | "interest";

export interface LinkedTerms {
  emi: number | null;
  rate: number | null;
  interest: number | null;
}

/**
 * Fill in the two linked fields the user did not just type, from the one they did (`source`).
 * Returns null when there is not enough to work from (no amount, tenure or source value).
 */
export function linkedTerms(source: LinkedField, value: number, principal: number, months: number): LinkedTerms | null {
  if (!valid(principal, months) || !Number.isFinite(value)) return null;
  if (source === "rate") {
    const emi = emiFromRate(principal, value, months);
    return emi === null ? null : { emi, rate: value, interest: interestFromEmi(principal, emi, months) };
  }
  if (source === "interest") {
    const emi = emiFromInterest(principal, value, months);
    // The rate comes from the exact EMI, not the rounded one, so it matches the interest typed.
    const rate = rateFromEmi(principal, (principal + value) / months, months);
    return emi === null ? null : { emi, rate, interest: value };
  }
  return { emi: value, rate: rateFromEmi(principal, value, months), interest: interestFromEmi(principal, value, months) };
}

/**
 * The final EMI implied by the terms: what `months - 1` regular EMIs leave of `total`. Lenders round
 * the EMI and settle the difference here, so it can be a little less or more than the EMI. Null
 * unless it is between zero and twice the EMI (the server applies the same rule; outside it the
 * figures disagree and the schedule follows the EMI alone).
 */
export function lastEmiFor(total: number, emi: number, months: number): number | null {
  if (!(total > 0) || !(emi > 0) || !Number.isInteger(months) || months < 1) return null;
  const last = Math.round((total - emi * (months - 1)) * 100) / 100;
  return last > 0 && last < 2 * emi ? last : null;
}

/** The total interest that makes the final EMI `last`, or null if it would be negative. */
export function interestForLastEmi(principal: number, emi: number, months: number, last: number): number | null {
  if (!valid(principal, months) || !(emi > 0) || !(last > 0)) return null;
  const interest = Math.round((emi * (months - 1) + last - principal) * 100) / 100;
  return interest < 0 ? null : interest;
}

/**
 * `iso` ("YYYY-MM-DD") moved by `months`, keeping its day of the month where the month has it
 * (31 Jan + 1 → 28/29 Feb), as the server's schedule does.
 */
export function addMonthsISO(iso: string, months: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

/** How many monthly EMIs from `firstEmi` fell due before `today`, at most `tenure`. */
export function emisDueBefore(firstEmi: string, today: string, tenure: number): number {
  if (!firstEmi || !Number.isInteger(tenure) || tenure < 1) return 0;
  let count = 0;
  while (count < tenure && addMonthsISO(firstEmi, count) < today) count += 1;
  return count;
}

/** What is still owed after `paid` EMIs: the regular EMIs come first and the last one settles the rest. */
export function owedAfter(total: number, emi: number, tenure: number, paid: number): number | null {
  if (!(total > 0) || !(emi > 0) || !Number.isInteger(paid) || paid < 0 || paid >= tenure) return null;
  const owed = Math.round((total - emi * paid) * 100) / 100;
  return owed > 0 ? owed : null;
}

/**
 * How many EMIs it takes to repay `owed`, as the server's schedule counts them: regular EMIs then
 * the lender's `last` EMI when what is owed is exactly that, otherwise EMIs until it is repaid.
 */
export function emisToRepay(owed: number, emi: number, last: number | null): number {
  if (!(owed > 0) || !(emi > 0)) return 0;
  const [owedPaise, emiPaise] = [Math.round(owed * 100), Math.round(emi * 100)];
  if (last !== null) {
    const rest = owedPaise - Math.round(last * 100);
    if (rest >= 0 && rest % emiPaise === 0) return rest / emiPaise + 1;
  }
  return Math.ceil(owedPaise / emiPaise);
}
