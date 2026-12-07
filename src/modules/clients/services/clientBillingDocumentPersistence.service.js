import { calculateInvoiceTotals } from "../utils/clientInvoice.utils.js";
import Client from "../models/client.model.js";
import ClientCompany from "../models/clientCompany.model.js";
import { createCountId } from "../../common/services/counter.service.js";


// Allocates a shared yearly sequence using the existing atomic counter service.
// UTC creation year determines the prefix; failed saves may leave sequence gaps.
export async function allocateDocumentNumber(config, now = new Date(), session) {
  const year = now.toISOString().slice(0, 4);
  const sequence = await createCountId("client-" + config.kind + "-" + year, session);
  return config.prefix + "-" + year + "-" + String(sequence).padStart(4, "0");
}

// Verifies company ownership and snapshots its current VAT registration number.
// All database operations remain in services, including save middleware helpers.
export async function validateDocumentReferences(document, config) {
  const session = document.$session?.() ?? null;
  if (!await Client.exists({ _id: document.clientId }).session(session)) {
    throw new config.ErrorClass("CLIENT_NOT_FOUND", "The client was not found.", 404);
  }
  const company = await ClientCompany.findOne({ _id: document.companyId, client: document.clientId }).session(session).lean().exec();
  if (!company) throw new config.ErrorClass(config.errorPrefix + "_COMPANY_MISMATCH", "The company does not belong to this client.");
  if (document.isNew && document.trnNo !== undefined && document.trnNo !== company.vatTaxRegistrationNumber) {
    throw new config.ErrorClass(config.errorPrefix + "_TRN_MISMATCH", "trnNo must match the selected company's VAT registration number.", 422,
      [{ field: "trnNo", issue: "Use the selected company's vatTaxRegistrationNumber." }]);
  }
  document.trnNo = company.vatTaxRegistrationNumber;
}

// Prepares company information and generated identity for document saves.
// New documents receive a counter number regardless of caller-supplied values.
export function createDocumentSaveHook(config) {
  // Validates references and totals before allocating the configured identity.
  // The server-selected model configuration isolates the numbering sequences.
  return async function prepareClientDocumentForSave() {
    Object.assign(this, calculateInvoiceTotals(this.service, this.discount));
    await validateDocumentReferences(this, config);
    if (this.isNew) this[config.numberField] = await allocateDocumentNumber(config, this.$locals.documentNow ?? this.$locals.invoiceNow ?? new Date(), this.$session());
  };
}
