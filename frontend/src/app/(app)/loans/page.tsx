"use client";

import { LoanDocumentsPanel } from "@/features/documents";
import { LoansPage } from "@/features/loans";

// A feature cannot import another feature, so this route is where the two are put together:
// the loan drawer shows the Documents feature's panel for that loan. It is a client component
// because a function cannot be passed from a server component to a client one.
export default function Loans() {
  return <LoansPage renderDocuments={(loan) => <LoanDocumentsPanel loanId={loan.id} />} />;
}
