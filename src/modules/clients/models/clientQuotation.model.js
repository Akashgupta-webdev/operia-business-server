import mongoose from "mongoose";
import { createClientDocumentSchema } from "./clientBillingDocument.schema.js";
import { QUOTATION_CONFIG } from "../config/clientBillingDocument.config.js";

export const clientQuotationSchema = createClientDocumentSchema(QUOTATION_CONFIG);
const ClientQuotation = mongoose.models.ClientQuotation || mongoose.model("ClientQuotation", clientQuotationSchema);
export default ClientQuotation;
