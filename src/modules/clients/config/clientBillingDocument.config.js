import { ClientInvoiceError } from "../errors/clientInvoice.error.js";
import { ClientQuotationError } from "../errors/clientQuotation.error.js";
export const INVOICE_CONFIG = Object.freeze({
  kind: "invoice", collection: "clientInvoices", numberField: "invoiceNo", typeField: "invoiceType",
  listNumberField: "invoiceId", prefix: "OP", errorPrefix: "INVOICE", ErrorClass: ClientInvoiceError,
});
export const QUOTATION_CONFIG = Object.freeze({
  kind: "quotation", collection: "clientQuotations", numberField: "quotationNo", typeField: "quotationType",
  listNumberField: "quotationId", prefix: "QT", errorPrefix: "QUOTATION", ErrorClass: ClientQuotationError,
});
