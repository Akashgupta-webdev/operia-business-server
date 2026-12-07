export class ClientQuotationError extends Error {
  // Carries safe quotation failures to the existing HTTP error middleware.
  // Stable codes distinguish validation, missing records and version conflicts.
  constructor(code, message, status = 422, details = []) {
    super(message);
    this.name = "ClientQuotationError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}
