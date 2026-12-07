import logger from "../../../logger/index.js";
import { serializeInvoiceDetail } from "../utils/clientInvoice.utils.js";

// Builds route-specific document handlers while keeping persistence in the service.
// Responses follow the standard envelope, version header and safe error contract.
export function createClientDocumentHandler(action, service, config) {
  // Executes the validated document operation and responds only after it completes.
  // Logs safe failure metadata to the terminal and application logger for diagnosis.
  return async function handleClientDocumentRequest(req, res, next) {
    try {
      const id = req.validatedParams.id;
      const meta = { correlationId: req.correlationId };
      if (action === "list") return res.json({ ...await service.list(req.validatedQuery), meta });
      const data = action === "create" ? await service.create(req.validatedBody)
        : action === "update" ? await service.update(id, req.validatedBody)
          : action === "delete" ? await service.delete(id, req.validatedQuery.expectedVersion)
            : await service.detail(id);
      if (action !== "delete") res.set("ETag", `"${data.version}"`);
      if (action === "create") res.location(`/api/v1/client/${config.kind}s/${data._id}`);
      return res.status(action === "create" ? 201 : 200).json({
        data: action === "detail" ? serializeInvoiceDetail(data) : data,
        meta,
      });
    } catch (error) {
      let responseError = error;
      if (["ValidationError", "CastError", "StrictModeError"].includes(error.name)) {
        responseError = new config.ErrorClass("VALIDATION_FAILED", `The ${config.kind} request is invalid.`);
      } else if (error.name === "VersionError" || error.code === 11000) {
        responseError = new config.ErrorClass("VERSION_CONFLICT", `The ${config.kind} changed or its number already exists. Retry.`, 409);
      }
      const details = { action, errorName: responseError.name, errorCode: responseError.code, correlationId: req.correlationId };
      console.error(`Client ${config.kind} request failed.`, details);
      logger.error(`Client ${config.kind} request failed.`, details);
      return next(responseError);
    }
  };
}
