import { INVOICE_CONFIG } from "../config/clientBillingDocument.config.js";
import { allocateDocumentNumber, validateDocumentReferences, createDocumentSaveHook } from "./clientBillingDocumentPersistence.service.js";
// Preserves the invoice counter API for existing callers and migrations.
// Quotations allocate an independent sequence through the shared helper.
export function allocateInvoiceNumber(now = new Date(), session) {
  return allocateDocumentNumber(INVOICE_CONFIG, now, session);
}
// Preserves invoice ownership and TRN validation for existing callers.
// All reference queries remain in the shared persistence service.
export function validateInvoiceReferences(invoice) {
  return validateDocumentReferences(invoice, INVOICE_CONFIG);
}
export const prepareInvoiceForSave = createDocumentSaveHook(INVOICE_CONFIG);
