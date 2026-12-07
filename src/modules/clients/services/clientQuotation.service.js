import ClientQuotation from "../models/clientQuotation.model.js";
import { QUOTATION_CONFIG } from "../config/clientBillingDocument.config.js";
import { createClientDocumentService } from "./clientBillingDocument.service.js";
const service = createClientDocumentService(ClientQuotation, QUOTATION_CONFIG);
export const createClientQuotation = service.create;
export const getClientQuotation = service.detail;
export const updateClientQuotation = service.update;
export const deleteClientQuotation = service.delete;
export const listClientQuotations = service.list;

