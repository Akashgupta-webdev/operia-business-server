import { createClientDocumentHandler } from "./clientBillingDocument.controller.js";
import { INVOICE_CONFIG } from "../config/clientBillingDocument.config.js";
import { createClientInvoice, getClientInvoice, listClientInvoices, updateClientInvoice, deleteClientInvoice } from "../services/clientInvoice.service.js";
const service = { create: createClientInvoice, detail: getClientInvoice, list: listClientInvoices, update: updateClientInvoice, delete: deleteClientInvoice };
// Builds a handler with the fixed resource service and configuration.
// The shared controller retains logging, response envelopes and version headers.
export function createInvoiceHandler(action) {
  return createClientDocumentHandler(action, service, INVOICE_CONFIG);
}
