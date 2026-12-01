export const expenseCategories = [
  "Housing",
  "Groceries",
  "Food & Dining",
  "Transport",
  "Utilities",
  "Shopping",
  "Healthcare",
  "Travel",
  "Education",
  "Other",
];

export const incomeCategories = [
  "Salary",
  "Freelance",
  "Business",
  "Interest",
  "Investment Returns",
  "Gift",
  "Other",
];

export const paymentMethods = ["UPI", "Credit card", "Debit card", "Bank transfer", "Cash"];

/** Sort choices shown to the user, and the API ordering each one means. */
export const sortOptions = {
  "Newest first": "-date",
  "Oldest first": "date",
  "Amount: high to low": "-amount",
} as const;
export type SortLabel = keyof typeof sortOptions;

export const ALL_CATEGORIES = "All categories";
export const ALL_TYPES = "All types";
export const ALL_METHODS = "All methods";
