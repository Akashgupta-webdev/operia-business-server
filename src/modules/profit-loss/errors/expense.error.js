export class ExpenseValidationError extends Error {
  // Converts invalid Expense request fields into the shared field-addressable 422 contract.
  // Structured details allow clients to render every Joi issue beside its form field.
  constructor(details) {
    super("The expense creation request is invalid.");
    this.name = "ExpenseValidationError";
    this.status = 422;
    this.code = "VALIDATION_FAILED";
    this.details = details;
  }
}

export class ExpenseNotFoundError extends Error {
  // Represents an expense that does not exist at deletion time.
  // The shared error middleware translates this into a safe 404 response.
  constructor() {
    super("Expense not found.");
    this.name = "ExpenseNotFoundError";
    this.status = 404;
    this.code = "EXPENSE_NOT_FOUND";
    this.details = [];
  }
}
