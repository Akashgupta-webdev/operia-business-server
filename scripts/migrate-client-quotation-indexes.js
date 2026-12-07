import "dotenv/config";
import mongoose from "mongoose";
import ClientQuotation from "../src/modules/clients/models/clientQuotation.model.js";
import Counter from "../src/modules/common/models/counter.model.js";

// Creates only additive quotation and shared counter indexes for deployment.
// Existing invoice collections and indexes are never rewritten or dropped.
async function migrateClientQuotationIndexes() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required.");
  try {
    await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false });
    await ClientQuotation.createCollection();
    await ClientQuotation.createIndexes();
    await Counter.createIndexes();
    console.log("Quotation indexes are ready.");
  } finally {
    await mongoose.disconnect();
  }
}

// Reports deployment failure without exposing connection credentials.
// A nonzero exit code prevents a failed migration from appearing successful.
migrateClientQuotationIndexes().catch(function reportQuotationMigrationFailure(error) {
  console.error("Quotation index migration failed.", { name: error.name, code: error.code });
  process.exitCode = 1;
});
