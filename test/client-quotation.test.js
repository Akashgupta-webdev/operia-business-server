import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import ClientQuotation from "../src/modules/clients/models/clientQuotation.model.js";
import Client from "../src/modules/clients/models/client.model.js";
import ClientCompany from "../src/modules/clients/models/clientCompany.model.js";
import Counter from "../src/modules/common/models/counter.model.js";
import ClientInvoice from "../src/modules/clients/models/clientInvoice.model.js";
import { allocateDocumentNumber } from "../src/modules/clients/services/clientBillingDocumentPersistence.service.js";
import { INVOICE_CONFIG, QUOTATION_CONFIG } from "../src/modules/clients/config/clientBillingDocument.config.js";

test("quotation collection, indexes and numbering stay independent from invoices", async (t) => {
  assert.equal(ClientQuotation.collection.name, "clientQuotations");
  assert.equal(ClientInvoice.collection.name, "clientInvoices");
  assert.notEqual(ClientQuotation.schema, ClientInvoice.schema);
  assert.ok(ClientQuotation.schema.indexes().some(([keys, options]) => keys.quotationNo === 1 && options.unique));
  assert.equal(ClientQuotation.schema.path("invoiceNo"), undefined);
  assert.equal(ClientInvoice.schema.path("quotationNo"), undefined);
  const counts = new Map();
  t.mock.method(Counter, "findOneAndUpdate", ({ name }) => {
    const count = (counts.get(name) ?? 0) + 1;
    counts.set(name, count);
    return { exec: async () => ({ count }) };
  });
  const now = new Date("2026-12-08T00:00:00Z");
  assert.equal(await allocateDocumentNumber(QUOTATION_CONFIG, now), "QT-2026-0001");
  assert.equal(await allocateDocumentNumber(INVOICE_CONFIG, now), "OP-2026-0001");
  assert.equal(await allocateDocumentNumber(QUOTATION_CONFIG, now), "QT-2026-0002");
});

test("quotation save uses optimistic concurrency to reject a competing edit", async (t) => {
  t.mock.method(Client, "exists", () => ({ session: async () => ({}) }));
  t.mock.method(ClientCompany, "findOne", () => ({
    session() { return this; }, lean() { return this; }, exec: async () => ({ vatTaxRegistrationNumber: "12345" }),
  }));
  const quotation = ClientQuotation.hydrate({ ...createQuotation().toObject(), quotationNo: "QT-2026-0001", version: 2 });
  quotation.remark = "Concurrent edit";
  t.mock.method(ClientQuotation.collection, "updateOne", async (filter, update) => {
    assert.equal(filter.version, 2);
    assert.equal(update.$inc.version, 1);
    return { acknowledged: true, matchedCount: 0, modifiedCount: 0 };
  });
  await assert.rejects(quotation.save(), { name: "VersionError" });
});

// Builds a valid quotation with exact decimal line totals.
// Individual tests override fields to exercise the persistence rules.
function createQuotation() {
  return new ClientQuotation({
    clientId: new mongoose.Types.ObjectId(), companyId: new mongoose.Types.ObjectId(),
    contactNo: "+971501234567", emirate: "Dubai",
    service: [{ itemDescription: "Filing", qty: 1, govtRate: "0.00", servicePrice: "400.00", taxCode: 5, taxAmount: "20.00", grandTotal: "420.00" }],
  });
}

test("quotation stores exact totals and recalculates after line edits", async () => {
  const quotation = createQuotation();
  await quotation.validate();
  assert.equal(String(quotation.grandTotalAmount), "420.00");
  quotation.service[0].taxAmount = "0.01";
  quotation.service[0].grandTotal = "0.10";
  quotation.service.push({ ...quotation.service[0].toObject(), qty: 0.5, taxAmount: "0.02", grandTotal: "0.20" });
  quotation.grandTotalAmount = "999";
  await quotation.validate();
  assert.equal(String(quotation.grandTotalAmount), "0.30");
  assert.equal(String(quotation.grandTotalTaxAmount), "0.03");
});

test("quotation rejects invalid quantities, tax codes and money", async () => {
  for (const [field, value] of [["qty", 0], ["qty", -1], ["qty", Infinity],
    ["servicePrice", "-1"], ["govtRate", "0.001"], ["taxAmount", "NaN"],
    ["grandTotal", "-1"], ["taxCode", 10], ["itemDescription", ""]]) {
    const quotation = createQuotation();
    quotation.service[0].set(field, value);
    await assert.rejects(quotation.validate(), { name: "ValidationError" });
  }
  const quotation = createQuotation();
  quotation.service = [];
  await assert.rejects(quotation.validate(), { name: "ValidationError" });
});

test("quotation validates all emirates and UAE contact formats", async () => {
  for (const contactNo of ["0501234567", "+971501234567", "00971501234567", "041234567"]) {
    const quotation = createQuotation(); quotation.contactNo = contactNo; await quotation.validate();
  }
  for (const [field, value] of [["contactNo", "+15551234567"], ["contactNo", "050123"], ["emirate", "London"]]) {
    const quotation = createQuotation(); quotation.set(field, value);
    await assert.rejects(quotation.validate(), { name: "ValidationError" });
  }
});

test("actual save hooks generate numbers, copy TRN and persist updated totals", async (t) => {
  t.mock.method(Client, "exists", () => ({ session: async () => ({}) }));
  t.mock.method(ClientCompany, "findOne", () => ({
    session() { return this; }, lean() { return this; }, exec: async () => ({ vatTaxRegistrationNumber: "12345" }),
  }));
  let allocations = 0;
  t.mock.method(Counter, "findOneAndUpdate", () => ({ exec: async () => ({ count: ++allocations }) }));
  let stored;
  t.mock.method(ClientQuotation.collection, "insertOne", async (doc) => { stored = doc; return { acknowledged: true, insertedId: doc._id }; });
  t.mock.method(ClientQuotation.collection, "updateOne", async (_filter, update) => { stored = update.$set; return { acknowledged: true, matchedCount: 1, modifiedCount: 1 }; });
  const quotation = createQuotation();
  quotation.$locals.documentNow = new Date("2026-01-01T00:00:00Z");
  quotation.quotationNo = "caller-supplied";
  await quotation.save();
  assert.equal(stored.quotationNo, "QT-2026-0001");
  assert.equal(stored.trnNo, "12345");
  quotation.service[0].grandTotal = "500.00";
  await quotation.save();
  assert.equal(String(stored.grandTotalAmount), "500.00");
  assert.equal(allocations, 1);
});

test("scalar query edits work and monetary query writes require document saves", async (t) => {
  let stored;
  t.mock.method(ClientQuotation.collection, "updateOne", async (_filter, update) => { stored = update.$set; return { matchedCount: 1 }; });
  const quotation = createQuotation();
  await ClientQuotation.updateOne({ _id: quotation._id }, { $set: { remark: "Updated" } });
  assert.equal(stored.remark, "Updated");
  for (const update of [{ $set: { service: quotation.service.toObject() } }, { $set: { discount: 10 } }, { $unset: { discount: 1 } }, { $inc: { "service.0.taxAmount": 1 } }, { $set: { grandTotalAmount: "0" } }, { $unset: { service: 1 } }, { $rename: { customerName: "service" } }]) {
    await assert.rejects(ClientQuotation.updateOne({ _id: quotation._id }, update));
  }
  await assert.rejects(ClientQuotation.updateOne({}, { $set: { service: [] } }));
  await assert.rejects(ClientQuotation.insertMany([quotation.toObject()]));
  await assert.rejects(ClientQuotation.bulkWrite([]));
});

test("percentage discount recalculates exactly and leaves supplied tax unchanged", async () => {
  const quotation = createQuotation();
  for (const [discount, expected] of [[0, "420.00"], [10, "378.00"], [12.25, "368.55"], [100, "0.00"]]) {
    quotation.discount = discount;
    await quotation.validate();
    assert.equal(String(quotation.grandTotalAmount), expected);
    assert.equal(String(quotation.grandTotalTaxAmount), "20.00");
  }
  quotation.discount = 50;
  quotation.service[0].grandTotal = "0.01";
  await quotation.validate();
  assert.equal(String(quotation.grandTotalAmount), "0.01");
  for (const discount of [-1, 100.01, 1.001, null, Infinity]) {
    const invalid = createQuotation();
    invalid.discount = discount;
    await assert.rejects(invalid.validate(), { name: "ValidationError" });
  }
});
