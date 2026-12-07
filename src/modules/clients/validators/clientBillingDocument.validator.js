import { UAE_EMIRATES, UAE_CONTACT_PATTERN } from "../utils/clientInvoice.utils.js";
import Joi from "joi";
import { CLIENT_INVOICE_TAX_CODES, CLIENT_INVOICE_TYPES } from "../models/clientBillingDocument.schema.js";

const identifier = Joi.string().hex().length(24);
const amount = Joi.string().pattern(/^\d{1,16}(?:\.\d{1,2})?$/);
const item = Joi.object({
  itemDescription: Joi.string().trim().required(),
  qty: Joi.number().positive().required(),
  govtRate: amount.required(), servicePrice: amount.required(),
  taxCode: Joi.number().valid(...CLIENT_INVOICE_TAX_CODES).required(),
  taxAmount: amount.required(), grandTotal: amount.required(),
}).unknown(false);
// Shares request rules while keeping each document's field names strict.
// The route configuration fixes the resource; request data cannot switch models.
export function createClientDocumentValidator(config) {
  const fields = {
    companyId: identifier,
    [config.typeField]: Joi.string().valid(...CLIENT_INVOICE_TYPES),
    customerName: Joi.string().trim(),
    emirate: Joi.string().valid(...UAE_EMIRATES),
    contactNo: Joi.string().trim().pattern(UAE_CONTACT_PATTERN),
    fullAddress: Joi.string().trim(), emailAddress: Joi.string().trim().email(),
    issueDate: Joi.date().iso(), dueDate: Joi.date().iso(),
    service: Joi.array().items(item).min(1).max(100),
    discount: Joi.number().min(0).max(100).precision(2).strict(),
    remark: Joi.string().trim().max(2000).allow(""),
    accountNo: Joi.string().trim(), switftBIC: Joi.string().trim(), iban: Joi.string().trim(),
  };
  const createSchema = Joi.object({
    ...fields,
    clientId: identifier.required(),
    companyId: identifier.required(),
    [config.typeField]: fields[config.typeField].required(),
    customerName: fields.customerName.required(),
    fullAddress: fields.fullAddress.required(),
    trnNo: Joi.string().trim().required(),
    emailAddress: fields.emailAddress.required(),
    issueDate: fields.issueDate.required(),
    dueDate: fields.dueDate.required(),
    service: fields.service.required(),
  }).required().unknown(false);
  const updateSchema = Joi.object({
    ...fields, expectedVersion: Joi.number().integer().min(0).required(),
  }).min(2).required().unknown(false);
  const querySchema = Joi.object({
    page: Joi.number().integer().min(1).max(1000000).default(1),
    limit: Joi.number().integer().min(1).max(100).default(25),
    search: Joi.string().trim().max(200).allow("").default(""),
  }).unknown(false);

  // Selects strict request schemas for the route's fixed document operation.
  // Server-managed identifiers, numbers and timestamps never enter write payloads.
  function validateDocumentRequest(action) {
    // Normalizes parameters, pagination and payload before calling the controller.
    // Collects field errors in the project's standard validation response shape.
    return function validateClientDocumentRequest(req, _res, next) {
      const options = { abortEarly: false, stripUnknown: false };
      const params = Joi.object(["detail", "update", "delete"].includes(action)
        ? { id: identifier.required() } : {}).unknown(false).validate(req.params, options);
      const bodySchema = action === "create" ? createSchema
        : action === "update" ? updateSchema : Joi.object({}).unknown(false);
      const selectedQuerySchema = action === "list" ? querySchema
        : action === "delete" ? Joi.object({ expectedVersion: Joi.number().integer().min(0).required() }).unknown(false)
          : Joi.object({}).unknown(false);
      const body = bodySchema.validate(req.body, options);
      const query = selectedQuerySchema.validate(req.query, options);
      const issues = [params, body, query].flatMap((result) => result.error?.details ?? []);
      if (issues.length) return next(new config.ErrorClass("VALIDATION_FAILED", `The ${config.kind} request is invalid.`, 422,
        issues.map((issue) => ({ field: issue.path.join("."), issue: issue.message }))));
      req.validatedParams = params.value;
      req.validatedBody = body.value;
      req.validatedQuery = query.value;
      return next();
    };
  }

  return { createSchema: createSchema, updateSchema: updateSchema, querySchema: querySchema, validateRequest: validateDocumentRequest };
}
