import Expense from "../model/expense.model.js";
import { ExpenseNotFoundError } from "../errors/expense.error.js";
import { buildProfitLossDateRange } from "./profitLoss.service.js";

// Converts the optional validated date-only string into a deterministic UTC Date value.
// All other normalized Expense fields pass through unchanged to Mongoose persistence.
const buildExpenseRecord = (expenseInformation) => ({
  ...expenseInformation,
  ...(expenseInformation.expenseDate
    ? {
        expenseDate: new Date(
          `${expenseInformation.expenseDate}T00:00:00.000Z`
        ),
      }
    : {}),
});

// Creates one Expense using the Joi-normalized request fields.
// Database access remains in the Profit and Loss service layer.
export const createExpense = async (expenseInformation) =>
  Expense.create(buildExpenseRecord(expenseInformation));

// Combines literal title search, category, and the reporting month's UTC interval.
// Undated expenses use createdAt consistently with the monthly Profit and Loss report.
export const buildExpenseFilter = ({ search, expenseCategory, month, year }) => {
  const filter = {};
  if (search) {
    filter.expenseTitle = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  }
  if (expenseCategory) filter.expenseCategory = expenseCategory;
  if (month && year) {
    const { startDate, endDate } = buildProfitLossDateRange({ month, year });
    const range = { $gte: startDate, $lt: endDate };
    filter.$or = [
      { expenseDate: range },
      { expenseDate: null, createdAt: range },
    ];
  }
  return filter;
};

// Loads a deterministic page and the count using the same combined expense filters.
// Model documents retain the existing public id and Decimal128 serialization contract.
export const getExpenses = async (query) => {
  const filter = buildExpenseFilter(query);
  const [expenses, total] = await Promise.all([
    Expense.find(filter).sort({ expenseDate: -1, createdAt: -1, _id: 1 })
      .skip((query.page - 1) * query.limit).limit(query.limit).exec(),
    Expense.countDocuments(filter).exec(),
  ]);
  return {
    expenses,
    page: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
  };
};

// Permanently removes exactly one expense by its validated identifier.
// An absent or previously deleted expense produces the same stable not-found error.
export const deleteExpense = async (expenseId) => {
  const expense = await Expense.findByIdAndDelete(expenseId).exec();
  if (!expense) throw new ExpenseNotFoundError();
  return { id: expense._id.toString() };
};
