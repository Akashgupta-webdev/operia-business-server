# Client service quotations

Client service quotation CRUD is authorized independently of the deferred insurance
Lead quotation workflow in `../06-workflows/quotation-flow.md`. It does not change
Lead status or create policies, payments, notifications, or invoices.

Use a separate ClientQuotation model and clientQuotations collection. Share the
invoice field definitions, validation, exact calculations, reference checks and
versioned CRUD implementation. Quotation-specific fields are quotationType and
quotationNo instead of invoiceType and invoiceNo. All other invoice fields and
rules in client-invoice-model.md apply, including required company TRN on POST,
ADMIN cookie authentication, Decimal128 write/list responses, numeric detail
responses, page/limit pagination and expectedVersion for PATCH/DELETE.

Routes are /api/v1/client/quotations and /api/v1/client/quotations/:id.
Generate QT-YYYY-0001 using UTC creation year and the independent atomic counter
client-quotation-YYYY. Both quotation types share this sequence. Numbers are
immutable and gaps are allowed after failed saves. A quotation never consumes an
invoice number. The type values remain Operio To Client and Client To Customer.

This endpoint explicitly follows the existing client invoice contract, including
expectedVersion rather than If-Match and no create idempotency guarantee.
Do not retry an uncertain POST automatically. dueDate keeps the existing date
field; expiry enforcement, acceptance and conversion are outside this CRUD scope.

Deployment is additive: create the new collection and its unique quotationNo and
clientId/issueDate/_id indexes. No invoice backfill or rewrite is needed. Use
scripts/migrate-client-quotation-indexes.js to create these indexes explicitly
where automatic index creation is disabled. Do not modify invoice indexes.

The standalone frontend contract is in ../frontend-handoff/quotations/README.md.
