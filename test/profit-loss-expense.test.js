import assert from "node:assert/strict";
import test from "node:test";

import mongoose from "mongoose";

import app from "../src/app.js";
import { issueTokenPair } from "../src/modules/authentication/services/token.service.js";
import Expense, {
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_METHODS,
} from "../src/modules/profit-loss/model/expense.model.js";
import ProfitLossRoute from "../src/modules/profit-loss/profitLoss.route.js";
import { createExpense, buildExpenseFilter } from "../src/modules/profit-loss/service/expense.service.js";
import { createExpenseBodySchema, getExpensesQuerySchema } from "../src/modules/profit-loss/validators/expense.validator.js";
import User from "../src/modules/user/models/user.model.js";

const TOKEN_CONFIG = {
  accessTokenSecret: "access-secret-with-at-least-thirty-two-characters",
  refreshTokenSecret: "refresh-secret-with-at-least-thirty-two-characters",
  accessTokenTtlSeconds: 900,
  refreshTokenTtlSeconds: 604800,
  cookieSecure: false,
  issuer: "insurance-crm",
  audience: "insurance-crm-web",
};

const completeExpense = {
  expenseTitle: "August office rent",
  expenseCategory: "Office Rent & Utilities",
  expenseAmount: "12500.00",
  expenseDate: "2026-08-30",
  paymentMethod: "Bank Transfer / Online",
  vendorName: "Example Properties LLC",
  receiptReference: "RENT-2026-08",
  notes: "Office rent for August 2026",
};

test("validates expense pagination and paired monthly filters", () => {
  assert.deepEqual(getExpensesQuerySchema.validate({}).value, { page: 1, limit: 50 });
  for (const query of [{ page: 0 }, { limit: 101 }, { month: 1 }, { year: 2026 },
    { month: 13, year: 2026 }, { expenseCategory: "unknown" }, { search: "x".repeat(201) }, { unknown: true }]) {
    assert.ok(getExpensesQuerySchema.validate(query).error);
  }
  const filter = buildExpenseFilter({ search: "rent.*", expenseCategory: "Office Rent & Utilities", month: 12, year: 2026 });
  assert.equal(filter.expenseTitle.$regex, "rent\\.\\*");
  assert.equal(filter.expenseTitle.$options, "i");
  assert.equal(filter.expenseCategory, "Office Rent & Utilities");
  assert.equal(filter.$or[0].expenseDate.$gte.toISOString(), "2026-12-01T00:00:00.000Z");
  assert.equal(filter.$or[0].expenseDate.$lt.toISOString(), "2027-01-01T00:00:00.000Z");
  assert.equal(filter.$or[1].expenseDate, null);
  assert.deepEqual(filter.$or[1].createdAt, filter.$or[0].expenseDate);
});

test("expense list and delete enforce API contracts and admin access", async (t) => {
  process.env.AUTH_ACCESS_TOKEN_SECRET = TOKEN_CONFIG.accessTokenSecret;
  process.env.AUTH_REFRESH_TOKEN_SECRET = TOKEN_CONFIG.refreshTokenSecret;
  let role = "ADMIN";
  let deleted = false;
  let findFilter;
  let countFilter;
  let skip;
  let limit;
  const expense = new Expense({ ...completeExpense, version: 0 });
  const id = expense._id.toString();
  t.mock.method(User, "findById", () => ({ exec: async () => ({
    _id: { toString: () => "user-123" }, role, status: "ACTIVE", version: 0,
  }) }));
  t.mock.method(Expense, "find", (filter) => {
    findFilter = filter;
    return { sort(order) {
      assert.deepEqual(order, { expenseDate: -1, createdAt: -1, _id: 1 });
      return this;
    }, skip(value) { skip = value; return this; }, limit(value) { limit = value; return this; },
    exec: async () => deleted ? [] : [expense] };
  });
  t.mock.method(Expense, "countDocuments", (filter) => {
    countFilter = filter;
    return { exec: async () => deleted ? 0 : 51 };
  });
  t.mock.method(Expense, "findByIdAndDelete", (value) => ({ exec: async () => {
    assert.equal(value, id);
    if (deleted) return null;
    deleted = true;
    return expense;
  } }));
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api/v1/profit-loss/expense`;
  const { accessToken } = issueTokenPair({ id: "user-123", role: "ADMIN" }, "session-123", TOKEN_CONFIG);
  const headers = { Cookie: `accessToken=${accessToken}` };
  const listed = await fetch(`${base}?page=2&search=rent&month=8&year=2026`, { headers });
  const body = await listed.json();
  assert.equal(listed.status, 200);
  assert.equal(body.data[0].id, id);
  assert.deepEqual(body.data[0].expenseAmount, { $numberDecimal: "12500.00" });
  assert.deepEqual(body.page, { page: 2, limit: 50, total: 51, totalPages: 2 });
  assert.ok(body.meta.correlationId);
  assert.deepEqual(findFilter, countFilter);
  assert.equal(skip, 50);
  assert.equal(limit, 50);
  assert.equal((await fetch(`${base}?month=8`, { headers })).status, 422);
  assert.equal((await fetch(`${base}/bad-id`, { method: "DELETE", headers })).status, 422);
  for (const method of ["GET", "DELETE"]) {
    const url = method === "GET" ? base : `${base}/${id}`;
    assert.equal((await fetch(url, { method })).status, 401);
    role = "AGENT";
    assert.equal((await fetch(url, { method, headers })).status, 403);
    role = "ADMIN";
  }
  assert.equal(deleted, false);
  const removed = await fetch(`${base}/${id}`, { method: "DELETE", headers });
  assert.equal(removed.status, 200);
  assert.deepEqual((await removed.json()).data, { id });
  const missing = await fetch(`${base}/${id}`, { method: "DELETE", headers });
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).error.code, "EXPENSE_NOT_FOUND");
  const empty = await (await fetch(base, { headers })).json();
  assert.deepEqual(empty.data, []);
  assert.equal(empty.page.totalPages, 0);
});

test("defines the documented Expense schema and enum values", async () => {
  assert.deepEqual(EXPENSE_CATEGORIES, [
    "Government & Authority Fees",
    "Typing & Amer Centers",
    "PRO Processing & Courier",
    "Office Rent & Utilities",
    "Software & Cloud Tools",
    "Salaries & Professional Fees",
    "Miscellaneous Operations",
  ]);
  assert.deepEqual(EXPENSE_PAYMENT_METHODS, [
    "Bank Transfer / Online",
    "Corporate Credit Card",
    "Cash / Petty Cash",
    "PRO Reimbursement",
  ]);

  const expense = new Expense({
    ...completeExpense,
    expenseDate: new Date("2026-08-30T00:00:00.000Z"),
  });
  await expense.validate();
  assert.equal(expense.expenseAmount.toString(), "12500.00");
  assert.equal(Expense.schema.options.collection, "expenses");
  assert.equal(Expense.schema.options.versionKey, "version");
});

test("enforces required Expense fields and model enum constraints", async () => {
  const missingRequired = new Expense({});
  const invalidEnums = new Expense({
    expenseTitle: "Invalid enums",
    expenseCategory: "Unknown",
    paymentMethod: "Cheque",
    expenseAmount: "-1.00",
  });

  const missingRequiredError = await missingRequired.validate().catch(
    (error) => error
  );
  const invalidEnumsError = await invalidEnums.validate().catch(
    (error) => error
  );

  assert.ok(missingRequiredError.errors.expenseTitle);
  assert.ok(missingRequiredError.errors.expenseCategory);
  assert.ok(invalidEnumsError.errors.expenseCategory);
  assert.ok(invalidEnumsError.errors.paymentMethod);
  assert.ok(invalidEnumsError.errors.expenseAmount);
});

test("validates and normalizes the Expense API body", () => {
  const valid = createExpenseBodySchema.validate({
    ...completeExpense,
    expenseTitle: "  August office rent  ",
  });
  const invalid = createExpenseBodySchema.validate(
    {
      expenseCategory: "Unknown",
      expenseAmount: 12500.5,
      expenseDate: "2026-02-31",
      paymentMethod: "Cheque",
      unknown: true,
    },
    { abortEarly: false }
  );

  assert.equal(valid.error, undefined);
  assert.equal(valid.value.expenseTitle, "August office rent");
  assert.deepEqual(
    invalid.error.details.map((detail) => detail.path.join(".")).sort(),
    [
      "expenseAmount",
      "expenseCategory",
      "expenseDate",
      "expenseTitle",
      "paymentMethod",
      "unknown",
    ]
  );
});

test("converts the validated expenseDate to midnight UTC in the service", async () => {
  const originalCreate = Expense.create;
  let createdPayload;
  Expense.create = async (payload) => {
    createdPayload = payload;
    return new Expense({ _id: new mongoose.Types.ObjectId(), ...payload });
  };

  try {
    await createExpense(completeExpense);

    assert.equal(
      createdPayload.expenseDate.toISOString(),
      "2026-08-30T00:00:00.000Z"
    );
    assert.equal(createdPayload.expenseAmount, "12500.00");
  } finally {
    Expense.create = originalCreate;
  }
});

test("serves POST /api/v1/profit-loss/expense for an Admin", async () => {
  process.env.AUTH_ACCESS_TOKEN_SECRET = TOKEN_CONFIG.accessTokenSecret;
  process.env.AUTH_REFRESH_TOKEN_SECRET = TOKEN_CONFIG.refreshTokenSecret;

  const expenseId = new mongoose.Types.ObjectId();
  const originalUserFindById = User.findById;
  const originalExpenseCreate = Expense.create;
  let createdPayload;

  User.findById = () => ({
    async exec() {
      return {
        _id: { toString: () => "user-123" },
        role: "ADMIN",
        status: "ACTIVE",
        version: 0,
      };
    },
  });
  Expense.create = async (payload) => {
    createdPayload = payload;
    const expense = new Expense({ _id: expenseId, ...payload });
    expense.set("version", 0);
    return expense;
  };

  const registeredRoute = ProfitLossRoute.stack.find(
    (layer) => layer.route?.path === "/expense" && layer.route.methods.post
  );
  assert.ok(registeredRoute);

  const server = app.listen(0);
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  const { accessToken } = issueTokenPair(
    { id: "user-123", role: "ADMIN" },
    "session-123",
    TOKEN_CONFIG
  );

  try {
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/api/v1/profit-loss/expense`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: `accessToken=${accessToken}`,
        },
        body: JSON.stringify(completeExpense),
      }
    );
    const body = await response.json();

    assert.equal(response.status, 201);
    assert.equal(response.headers.get("etag"), '"0"');
    assert.equal(
      response.headers.get("location"),
      `/api/v1/profit-loss/expense/${expenseId}`
    );
    assert.equal(createdPayload.expenseDate instanceof Date, true);
    assert.equal(body.data.id, expenseId.toString());
    assert.deepEqual(body.data.expenseAmount, { $numberDecimal: "12500.00" });
  } finally {
    User.findById = originalUserFindById;
    Expense.create = originalExpenseCreate;
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
