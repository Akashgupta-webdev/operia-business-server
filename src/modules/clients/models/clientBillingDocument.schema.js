import mongoose from "mongoose";
import { createModelOptions } from "../../common/models/model.schema.js";
import { calculateInvoiceTotals, isValidInvoiceAmount, isValidInvoiceDiscount, UAE_EMIRATES, UAE_CONTACT_PATTERN } from "../utils/clientInvoice.utils.js";
import { createDocumentSaveHook } from "../services/clientBillingDocumentPersistence.service.js";

const { Schema } = mongoose;
export const CLIENT_INVOICE_TYPES = Object.freeze(["Operio To Client", "Client To Customer"]);
export const CLIENT_INVOICE_TAX_CODES = Object.freeze([0, 5]);
const amountField = {
  type: Schema.Types.Decimal128, required: true,
  validate: { validator: isValidInvoiceAmount, message: "Amount must be non-negative with at most two decimal places." },
};
const clientInvoiceItemSchema = new Schema({
  itemDescription: { type: String, trim: true, required: true },
  qty: { type: Number, required: true, validate: {
    // Allows fractional quantities while rejecting zero and non-finite values.
    // Line monetary totals remain explicitly supplied document facts.
    validator: function isPositiveQuantity(value) { return Number.isFinite(value) && value > 0; },
    message: "Quantity must be greater than zero.",
  } },
  govtRate: amountField,
  servicePrice: amountField,
  taxCode: { type: Number, enum: CLIENT_INVOICE_TAX_CODES, required: true },
  taxAmount: amountField,
  grandTotal: amountField,
}, { _id: false, strict: "throw" });

// Builds independent schemas from shared field and invariant definitions.
// Each model gets its own collection, identity index and configured save hook.
export function createClientDocumentSchema(config) {
  const { numberField, typeField } = config;
  const documentSchema = new Schema({
    clientId: { type: Schema.Types.ObjectId, ref: "Client", required: true, immutable: true },
    companyId: { type: Schema.Types.ObjectId, ref: "ClientCompany", required: true },
    [typeField]: { type: String, enum: CLIENT_INVOICE_TYPES, default: "Operio To Client", required: true },
    customerName: { type: String, trim: true },
    emirate: { type: String, enum: UAE_EMIRATES },
    contactNo: { type: String, trim: true, match: [UAE_CONTACT_PATTERN, "Use a valid UAE mobile or landline number."] },
    fullAddress: { type: String, trim: true },
    trnNo: { type: String, trim: true },
    emailAddress: { type: String, trim: true },
    issueDate: { type: Date, required: true, default: Date.now },
    dueDate: { type: Date },
    service: { type: [clientInvoiceItemSchema], required: true, default: undefined, validate: {
      // Requires billable service lines on document and query writes.
      // Blank display rows are not persisted as document services.
      validator: function hasServices(value) { return Array.isArray(value) && value.length > 0; },
      message: "Invoice must contain at least one service.",
    } },
    grandTotalTaxAmount: { ...amountField, default: "0.00" },
    grandTotalAmount: { ...amountField, default: "0.00" },
    discount: { type: Number, default: 0, validate: {
      validator: isValidInvoiceDiscount,
      message: "Discount must be a percentage from 0 to 100 with at most two decimals.",
    } },
    remark: { type: String, trim: true, maxlength: 2000 },
    [numberField]: { type: String, trim: true, immutable: true },
    accountNo: { type: String, trim: true },
    switftBIC: { type: String, trim: true },
    iban: { type: String, trim: true },
  }, { ...createModelOptions(config.collection), strict: "throw" });

  // Recalculates stored totals before validation and persistence.
  // Invalid monetary inputs become validation errors rather than rounded amounts.
  function refreshDocumentTotals() {
    try { Object.assign(this, calculateInvoiceTotals(this.service, this.discount)); }
    catch (error) { this.invalidate("service", error.message); }
  }
  documentSchema.pre("validate", refreshDocumentTotals);
  documentSchema.pre("save", createDocumentSaveHook(config));

  // Allows scalar edits while protecting totals that depend on both lines and discount.
  // Monetary edits use versioned document save through the document service.
  documentSchema.pre(["updateOne", "updateMany", "findOneAndUpdate"], function prepareDocumentUpdate() {
    const update = this.getUpdate();
    if (Array.isArray(update) || this.getOptions().upsert) throw new Error("Use document save for pipelines or upserts.");
    for (const [operator, values] of Object.entries(update ?? {})) {
      for (const key of operator.startsWith("$") ? Object.keys(values) : [operator]) {
        if (["clientId", "companyId", "trnNo", numberField, "grandTotalTaxAmount", "grandTotalAmount", "discount", "service"].some((field) => key === field || key.startsWith(field + "."))
          || key.startsWith("service.") || (key === "service" && operator !== "$set" && operator !== "service")
          || operator === "$rename") {
          throw new Error("Use document save for reference, generated-field or partial service changes.");
        }
      }
    }
    this.setOptions({ runValidators: true });
  });

  // Prevents bulk and replacement writes from bypassing document invariants.
  // Use the document service for validated and versioned writes.
  documentSchema.pre(["replaceOne", "findOneAndReplace", "insertMany", "bulkWrite"], function rejectUnsafeDocumentWrite() {
    throw new Error("Use document document save for this operation.");
  });
  documentSchema.index({ [numberField]: 1 }, { unique: true });
  documentSchema.index({ clientId: 1, issueDate: -1, _id: 1 });
  return documentSchema;
}
export { clientInvoiceItemSchema };
