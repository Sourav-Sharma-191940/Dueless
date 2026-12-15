"use client";

import { InsurancePage } from "@/features/insurance";
import { PolicyDocumentsPanel, useAttachFiles } from "@/features/documents";

export default function Insurance() {
  const attachFiles = useAttachFiles("insurancePolicy", "Insurance");
  return (
    <InsurancePage
      attachFiles={attachFiles}
      renderDocuments={(policy) => <PolicyDocumentsPanel policyId={policy.id} />}
    />
  );
}
