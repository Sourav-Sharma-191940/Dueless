/**
 * Public API of the documents feature. Code outside this folder may import only
 * from here (enforced by ESLint), so internals can change freely.
 */
export { DocumentsPage } from "./DocumentsPage";
export { LoanDocumentsPanel, PolicyDocumentsPanel } from "./components/LoanDocumentsPanel";
export { useAttachFiles } from "./hooks";
