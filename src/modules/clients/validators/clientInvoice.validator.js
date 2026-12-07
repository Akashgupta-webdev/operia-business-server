import { createClientDocumentValidator } from "./clientBillingDocument.validator.js";
import { INVOICE_CONFIG } from "../config/clientBillingDocument.config.js";
const validator = createClientDocumentValidator(INVOICE_CONFIG);
export const createInvoiceSchema = validator.createSchema;
export const updateInvoiceSchema = validator.updateSchema;
export const invoiceQuerySchema = validator.querySchema;
export const validateInvoiceRequest = validator.validateRequest;
