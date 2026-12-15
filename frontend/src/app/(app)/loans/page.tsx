"use client";

import { LoansPage } from "@/features/loans";
import { LoanDocumentsPanel, useAttachFiles } from "@/features/documents";

// A feature cannot import another feature, so this route is where they are put together: the loan
// drawer and the Add loan form use the Documents feature. It is a client component because a function
// cannot be passed from a server component to a client one.
export default function Loans() {
  const attachFiles = useAttachFiles("loan", "Financial");
  return (
    <LoansPage
      attachFiles={attachFiles}
      renderDocuments={(loan) => <LoanDocumentsPanel loanId={loan.id} />}
    />
  );
}
