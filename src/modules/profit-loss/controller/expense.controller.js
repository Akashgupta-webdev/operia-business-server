import logger from "../../../logger/index.js";
import { ExpenseValidationError } from "../errors/expense.error.js";
import {
  createExpense as createExpenseRecord,
  getExpenses as getExpenseRecords,
  deleteExpense as deleteExpenseRecord,
} from "../service/expense.service.js";

// Logs safe diagnostic context for expense operations without exposing financial data.
// Controllers delegate errors to the standard API error middleware after recording them.
const logExpenseFailure = (message, error, req) => {
  const context = { errorName: error.name, errorCode: error.code,
    actorId: req.user?.id, correlationId: req.correlationId };
  console.error(message, context);
  logger.error(message, context);
};

// Returns the filtered expense page using the standard collection envelope.
// Persistence and filtering are delegated to the expense service.
export const getExpenses = async (req, res, next) => {
  try {
    const result = await getExpenseRecords(req.validatedQuery);
    return res.status(200).json({ data: result.expenses, page: result.page,
      meta: { correlationId: req.correlationId } });
  } catch (error) {
    logExpenseFailure("Expense lookup failed.", error, req);
    return next(error);
  }
};

// Deletes one expense and confirms its identifier only after persistence succeeds.
// Missing records and unexpected failures use the shared error response contract.
export const deleteExpense = async (req, res, next) => {
  try {
    const result = await deleteExpenseRecord(req.validatedParams.expenseId);
    logger.info("Expense deleted.", { expenseId: result.id, actorId: req.user.id,
      correlationId: req.correlationId });
    return res.status(200).json({ data: result, meta: { correlationId: req.correlationId } });
  } catch (error) {
    logExpenseFailure("Expense deletion failed.", error, req);
    return next(error);
  }
};

// Converts model validation failures into the same field-addressable contract as Joi failures.
// This protects the API if persistence constraints become stricter than boundary validation.
const normalizeExpenseError = (error) =>
  error.name === "ValidationError"
    ? new ExpenseValidationError(
        Object.entries(error.errors).map(([field, validationError]) => ({
          field,
          issue: validationError.message,
        }))
      )
    : error;

// Creates one validated Expense and returns it in the standard resource envelope.
// Errors are safely logged without financial details and delegated to shared error handling.
export const createExpense = async (req, res, next) => {
  try {
    const expense = await createExpenseRecord(req.validatedBody);
    const expenseId = expense._id.toString();

    logger.info("Expense created.", {
      expenseId,
      actorId: req.user.id,
      correlationId: req.correlationId,
    });

    res.location(`/api/v1/profit-loss/expense/${expenseId}`);
    res.set("ETag", `"${expense.version}"`);
    return res.status(201).json({
      data: expense,
      meta: { correlationId: req.correlationId },
    });
  } catch (error) {
    const responseError = normalizeExpenseError(error);
    console.error("Expense creation failed.", {
      errorName: responseError.name,
      errorCode: responseError.code,
    });
    logger.error("Expense creation failed.", {
      errorName: responseError.name,
      errorCode: responseError.code,
      actorId: req.user?.id,
      correlationId: req.correlationId,
    });
    return next(responseError);
  }
};
