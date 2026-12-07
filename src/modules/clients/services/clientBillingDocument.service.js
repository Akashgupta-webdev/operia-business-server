import Client from "../models/client.model.js";
import ClientCompany from "../models/clientCompany.model.js";

// Binds CRUD to a fixed model and document vocabulary chosen by the server.
// Shared operations retain ownership checks and versioned writes.
export function createClientDocumentService(DocumentModel, config) {
  const { typeField, numberField, ErrorClass } = config;
  const editableFields = ["companyId", typeField, "customerName", "emirate", "contactNo", "fullAddress", "emailAddress", "issueDate", "dueDate", "service", "accountNo", "switftBIC", "iban", "discount", "remark"];
  const population = [
    { path: "clientId", select: "name mobileNumber emailAddress" },
    { path: "companyId", select: "companyName vatTaxRegistrationNumber" },
  ];

  // Creates a document after validating its shape and referenced ownership.
  // The generated number uses creation time even when issueDate is backdated.
  async function createClientDocument(body, now = new Date()) {
    const document = new DocumentModel({ ...body, issueDate: body.issueDate ?? now });
    document.$locals.documentNow = now;
    await document.save();
    return document.populate(population);
  }

  // Loads a single document and optionally expands its customer and line references.
  // Missing records use the same stable error across read and mutation endpoints.
  async function getClientDocument(id, populate = true) {
    const query = DocumentModel.findById(id);
    if (populate) query.populate(population);
    const document = await query.exec();
    if (!document) throw new ErrorClass("CLIENT_" + config.errorPrefix + "_NOT_FOUND", `The ${config.kind} was not found.`, 404);
    return document;
  }

  // Applies allow-listed edits with an explicit caller version and save-time concurrency.
  // Client ownership and the generated number remain unchanged across edits.
  async function updateClientDocument(id, body) {
    const document = await getClientDocument(id, false);
    if (document.version !== body.expectedVersion) {
      throw new ErrorClass("VERSION_CONFLICT", `The ${config.kind} changed. Reload and retry.`, 409);
    }
    for (const field of editableFields) {
      if (body[field] !== undefined) document.set(field, body[field]);
    }
    await document.validate();
    await document.save();
    return document.populate(population);
  }

  // Deletes only the caller's observed version to avoid losing a concurrent edit.
  // A missing id returns 404 while an existing newer version returns 409.
  async function deleteClientDocument(id, expectedVersion) {
    const document = await DocumentModel.findOneAndDelete({ _id: id, version: expectedVersion }).exec();
    if (!document) {
      await getClientDocument(id, false);
      throw new ErrorClass("VERSION_CONFLICT", `The ${config.kind} changed. Reload and retry.`, 409);
    }
    return { id: document._id.toString(), deleted: true };
  }

  // Searches literal client/company names and paginates documents with a stable tie-breaker.
  // Returns list summaries with the configured display field mapped to the generated document number.
  async function listClientDocuments({ page, limit, search }) {
    const filter = {};
    if (search) {
      const expression = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      const [clients, companies] = await Promise.all([
        Client.find({ name: expression }).select("_id").lean().exec(),
        ClientCompany.find({ companyName: expression }).select("_id").lean().exec(),
      ]);
      filter.$or = [
        { clientId: { $in: clients.map((client) => client._id) } },
        { companyId: { $in: companies.map((company) => company._id) } },
      ];
    }
    const [data, total] = await Promise.all([
      DocumentModel.find(filter).sort({ createdAt: -1, _id: 1 }).skip((page - 1) * limit)
        .limit(limit)
        .select(`_id ${numberField} clientId customerName ${typeField} grandTotalAmount issueDate dueDate`)
        .populate({ path: "clientId", select: "name" }).lean().exec(),
      DocumentModel.countDocuments(filter).exec(),
    ]);
    return {
      data: data.map((document) => ({
        _id: document._id.toString(),
        [config.listNumberField]: document[numberField] ?? null,
        clientName: document.clientId?.name ?? null,
        customerName: document.customerName ?? null,
        [typeField]: document[typeField] ?? null,
        grandTotalAmount: document.grandTotalAmount ?? null,
        issueDate: document.issueDate ?? null,
        dueDate: document.dueDate ?? null,
      })),
      page: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  return { create: createClientDocument, detail: getClientDocument, update: updateClientDocument, delete: deleteClientDocument, list: listClientDocuments };
}
