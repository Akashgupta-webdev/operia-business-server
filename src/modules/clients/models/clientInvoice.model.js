import mongoose from "mongoose";
import { createClientDocumentSchema } from "./clientBillingDocument.schema.js";
import { INVOICE_CONFIG } from "../config/clientBillingDocument.config.js";
export { CLIENT_INVOICE_TYPES, CLIENT_INVOICE_TAX_CODES, clientInvoiceItemSchema } from "./clientBillingDocument.schema.js";
export const clientInvoiceSchema = createClientDocumentSchema(INVOICE_CONFIG);
const ClientInvoice = mongoose.models.ClientInvoice || mongoose.model("ClientInvoice", clientInvoiceSchema);
export default ClientInvoice;
