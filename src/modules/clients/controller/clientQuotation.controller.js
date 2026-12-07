import { createClientDocumentHandler } from "./clientBillingDocument.controller.js";
import { QUOTATION_CONFIG } from "../config/clientBillingDocument.config.js";
import { createClientQuotation, getClientQuotation, listClientQuotations, updateClientQuotation, deleteClientQuotation } from "../services/clientQuotation.service.js";
const service = { create: createClientQuotation, detail: getClientQuotation, list: listClientQuotations, update: updateClientQuotation, delete: deleteClientQuotation };
// Builds a handler with the fixed resource service and configuration.
// The shared controller retains logging, response envelopes and version headers.
export function createQuotationHandler(action) {
  return createClientDocumentHandler(action, service, QUOTATION_CONFIG);
}
