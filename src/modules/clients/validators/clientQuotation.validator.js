import { createClientDocumentValidator } from "./clientBillingDocument.validator.js";
import { QUOTATION_CONFIG } from "../config/clientBillingDocument.config.js";
const validator = createClientDocumentValidator(QUOTATION_CONFIG);
export const createQuotationSchema = validator.createSchema;
export const updateQuotationSchema = validator.updateSchema;
export const quotationQuerySchema = validator.querySchema;
export const validateQuotationRequest = validator.validateRequest;
