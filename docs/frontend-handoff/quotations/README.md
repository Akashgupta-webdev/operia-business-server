# Client service quotation — frontend implementation contract

Implement the quotation feature in a separate frontend folder, for example
`src/features/quotations/`. Reuse the invoice form components and HTTP helper
where practical, with quotation-specific labels and endpoint configuration.
This folder is a standalone handoff: the frontend does not need backend files.

## Scope and authentication

- Base URL: your configured backend origin plus `/api/v1/client/quotations`.
- All five APIs require an authenticated **ADMIN** session. Use the existing
  cookie login flow and `credentials: "include"` with fetch.
- Write bodies are JSON (`Content-Type: application/json`), not FormData.
- Quotations have separate storage and numbers: `QT-2026-0001`. The server uses
  UTC creation year, regardless of issueDate. Both quotation types share a yearly
  sequence. Gaps are possible; never generate quotationNo in the frontend.
- Use `quotationType` and `quotationNo`, never `invoiceType` or `invoiceNo`.
- No approval, sending, acceptance, expiry enforcement, PDF generation or
  conversion-to-invoice endpoint is included. `dueDate` is a stored date only.
- POST has no idempotency guarantee. Disable duplicate submission and do not
  automatically retry a POST with an uncertain outcome.

## Routes

| Operation | Method and route | Success |
| --- | --- | --- |
| Create | `POST /api/v1/client/quotations` | 201, full write resource |
| List/search | `GET /api/v1/client/quotations?page=1&limit=25&search=Example` | 200, summaries and page |
| Detail/edit data | `GET /api/v1/client/quotations/:id` | 200, full detail resource |
| Edit | `PATCH /api/v1/client/quotations/:id` | 200, full write resource |
| Delete | `DELETE /api/v1/client/quotations/:id?expectedVersion=1` | 200, deletion result |

`:id` is the MongoDB record ID (24 hexadecimal characters), not quotationNo.
POST accepts no query parameters. Detail and PATCH accept no query parameters.
GET and DELETE have no request body. Unknown body/query/path fields are rejected.
An empty JSON object is tolerated on read/delete routes but should not be sent.

## Create request and field validation

All required fields below must be supplied on POST. On PATCH they are optional
except `expectedVersion`; at least one editable field must also be supplied.
Omitted PATCH fields retain their values. Null is rejected for every input field.

| Field | JSON type | POST | Rules / PATCH behavior |
| --- | --- | --- | --- |
| clientId | string | Required | 24 hex characters; Client must exist. Immutable; not accepted on PATCH. |
| companyId | string | Required | 24 hex characters; ClientCompany must belong to clientId. Editable. |
| quotationType | string | Required | Exactly `Operio To Client` or `Client To Customer`. |
| customerName | string | Required | Trimmed, nonempty. |
| fullAddress | string | Required | Trimmed, nonempty. |
| emailAddress | string | Required | Valid trimmed email. |
| trnNo | string | Required | Nonempty; must match company.vatTaxRegistrationNumber. Company needs a TRN before creation. Not accepted on PATCH; server refreshes it from company on save. |
| issueDate | ISO date string | Required | Example `2026-12-08T00:00:00.000Z`. |
| dueDate | ISO date string | Required | No date-order rule relative to issueDate. |
| service | array | Required | 1–100 complete line objects. PATCH replaces the whole array. |
| emirate | string | Optional | Abu Dhabi, Dubai, Sharjah, Ajman, Umm Al Quwain, Ras Al Khaimah, Fujairah. |
| contactNo | string | Optional | Compact UAE mobile/landline; e.g. `0501234567`, `+971501234567`, `00971501234567`, `041234567`. |
| accountNo | string | Optional | Trimmed, nonempty when supplied. |
| switftBIC | string | Optional | Trimmed, nonempty. **Keep this exact spelling.** |
| iban | string | Optional | Trimmed, nonempty; no additional IBAN checksum rule. |
| discount | number | Optional | Percentage 0–100, maximum two decimals; default 0. Numeric strings rejected. Send 0 to remove discount. |
| remark | string | Optional | Trimmed, maximum 2,000 characters. Empty string clears it. |
| expectedVersion | integer | PATCH only | Required on PATCH, nonnegative; use latest detail/write `version`. Not accepted on POST. |

Optional strings cannot be cleared with null/empty string except remark. Omit
unused fields when creating. Send actual JSON numbers for numeric fields.
The contact pattern is `^(?:0|\+971|00971)(?:5[024568]\d{7}|[234679]\d{7})$`.

Every service line requires these fields; no extra fields or nested IDs:

| Field | JSON type | Validation |
| --- | --- | --- |
| itemDescription | string | Trimmed, nonempty |
| qty | number | Finite, greater than zero; fractions allowed |
| govtRate | decimal string | Nonnegative; 1–16 integer digits; up to 2 decimals |
| servicePrice | decimal string | Same money rule |
| taxCode | number | Exactly 0 or 5 |
| taxAmount | decimal string | Same money rule |
| grandTotal | decimal string | Same money rule |

Money inputs match `^\d{1,16}(?:\.\d{1,2})?$`. Send `"400.00"`, not `400`.
Negative values, commas, currency symbols, exponent notation and extra decimals
are rejected. Zero is allowed. Total amounts must also fit the supported range.

The frontend supplies line taxAmount and grandTotal. The backend does **not**
infer a line formula from qty, govtRate, servicePrice or taxCode. Reuse the invoice
line calculation behavior. The server calculates:

```text
grandTotalTaxAmount = sum(service.taxAmount)
grandTotalAmount = roundHalfUp(sum(service.grandTotal) × (1 - discount / 100), 2)
```

Discount leaves line totals and grandTotalTaxAmount unchanged. Calculations use
exact integer fils. Do not send quotationNo, grandTotalTaxAmount,
grandTotalAmount, version, id, _id, createdAt or updatedAt in any write payload.

Complete POST example (replace IDs/TRN with real matching records):

```json
{
  "clientId": "68ad00000000000000000001",
  "companyId": "68ad00000000000000000002",
  "quotationType": "Operio To Client",
  "customerName": "Example Client",
  "fullAddress": "Dubai, UAE",
  "emailAddress": "client@example.com",
  "trnNo": "100000000000001",
  "issueDate": "2026-12-08T00:00:00.000Z",
  "dueDate": "2026-12-31T00:00:00.000Z",
  "emirate": "Dubai",
  "contactNo": "+971501234567",
  "discount": 10,
  "remark": "Service quotation",
  "service": [
    {
      "itemDescription": "VAT filing",
      "qty": 1,
      "govtRate": "0.00",
      "servicePrice": "400.00",
      "taxCode": 5,
      "taxAmount": "20.00",
      "grandTotal": "420.00"
    }
  ]
}
```

## Response formats — important for forms

POST/PATCH and list amounts use Decimal128 JSON objects:
`{ "$numberDecimal": "378.00" }`. GET detail amounts are JSON numbers (`378`).
This deliberately matches existing invoice behavior. For exact editing of large
amounts, note that detail numbers have JavaScript number precision; they do not
preserve trailing zeros. Do not perform currency calculations with binary floats.

Detail/write resources use **`id`**; list rows use **`_id`**. List `quotationId`
is the display number, not the database ID. Fetch detail before editing/deleting
to obtain version; list summaries do not include version.

clientId and companyId are **populated objects in detail/write responses**, but
**ID strings in requests**. Extract `.id` when building payloads. If a referenced
record was subsequently removed, a populated reference can be null.

Every response includes `meta.correlationId`. Successful create/detail/update
responses include ETag (`"0"`, `"1"`, etc.). Send version through expectedVersion;
If-Match is not used by these APIs. Optional unsaved fields may be absent;
detail always includes contactNo (string/null), discount (number, default 0), and
remark (string/null). Timestamps are ISO UTC strings.

### POST response

HTTP 201; `Location: /api/v1/client/quotations/68ad00000000000000000003`;
`ETag: "0"`. Example full body:

```json
{
  "data": {
    "id": "68ad00000000000000000003",
    "clientId": { "id": "68ad00000000000000000001", "name": "Example Client" },
    "companyId": { "id": "68ad00000000000000000002", "companyName": "Example Company", "vatTaxRegistrationNumber": "100000000000001" },
    "quotationType": "Operio To Client",
    "quotationNo": "QT-2026-0001",
    "customerName": "Example Client",
    "fullAddress": "Dubai, UAE",
    "emailAddress": "client@example.com",
    "trnNo": "100000000000001",
    "issueDate": "2026-12-08T00:00:00.000Z",
    "dueDate": "2026-12-31T00:00:00.000Z",
    "emirate": "Dubai",
    "contactNo": "+971501234567",
    "discount": 10,
    "remark": "Service quotation",
    "service": [{ "itemDescription": "VAT filing", "qty": 1, "govtRate": { "$numberDecimal": "0.00" }, "servicePrice": { "$numberDecimal": "400.00" }, "taxCode": 5, "taxAmount": { "$numberDecimal": "20.00" }, "grandTotal": { "$numberDecimal": "420.00" } }],
    "grandTotalTaxAmount": { "$numberDecimal": "20.00" },
    "grandTotalAmount": { "$numberDecimal": "378.00" },
    "version": 0,
    "createdAt": "2026-12-08T10:00:00.000Z",
    "updatedAt": "2026-12-08T10:00:00.000Z"
  },
  "meta": { "correlationId": "example-correlation-id" }
}
```

Selected client mobileNumber/emailAddress also appear when present. Banking
fields appear when supplied. Actual IDs, timestamps and numbers are server values.

### GET list request and response

`GET /api/v1/client/quotations?page=1&limit=25&search=Example`, no body.

| Query | Default | Validation |
| --- | --- | --- |
| page | 1 | Integer 1–1,000,000 |
| limit | 25 | Integer 1–100 |
| search | empty string | Trimmed string, maximum 200 characters; empty allowed |

Search matches client name OR company name, case-insensitively and literally.
It does not search quotationNo or customerName. URL-encode search text. Sorting
is createdAt descending, then _id ascending. Empty results return HTTP 200 with
data [], total 0 and totalPages 0. A page beyond available results returns [].

```json
{
  "data": [{
    "_id": "68ad00000000000000000003",
    "quotationId": "QT-2026-0001",
    "clientName": "Example Client",
    "customerName": "Example Client",
    "quotationType": "Operio To Client",
    "grandTotalAmount": { "$numberDecimal": "378.00" },
    "issueDate": "2026-12-08T00:00:00.000Z",
    "dueDate": "2026-12-31T00:00:00.000Z"
  }],
  "page": { "page": 1, "limit": 25, "total": 1, "totalPages": 1 },
  "meta": { "correlationId": "example-correlation-id" }
}
```

### GET detail request and response

`GET /api/v1/client/quotations/68ad00000000000000000003`, no body/query.
HTTP 200; `ETag: "0"`.

```json
{
  "data": {
    "id": "68ad00000000000000000003",
    "clientId": { "id": "68ad00000000000000000001", "name": "Example Client" },
    "companyId": { "id": "68ad00000000000000000002", "companyName": "Example Company", "vatTaxRegistrationNumber": "100000000000001" },
    "quotationType": "Operio To Client",
    "quotationNo": "QT-2026-0001",
    "customerName": "Example Client",
    "fullAddress": "Dubai, UAE",
    "emailAddress": "client@example.com",
    "trnNo": "100000000000001",
    "issueDate": "2026-12-08T00:00:00.000Z",
    "dueDate": "2026-12-31T00:00:00.000Z",
    "emirate": "Dubai",
    "contactNo": "+971501234567",
    "discount": 10,
    "remark": "Service quotation",
    "service": [{ "itemDescription": "VAT filing", "qty": 1, "govtRate": 0, "servicePrice": 400, "taxCode": 5, "taxAmount": 20, "grandTotal": 420 }],
    "grandTotalTaxAmount": 20,
    "grandTotalAmount": 378,
    "version": 0,
    "createdAt": "2026-12-08T10:00:00.000Z",
    "updatedAt": "2026-12-08T10:00:00.000Z"
  },
  "meta": { "correlationId": "example-correlation-id" }
}
```

### PATCH request and response

`PATCH /api/v1/client/quotations/68ad00000000000000000003`

```json
{ "expectedVersion": 0, "discount": 25, "remark": "" }
```

HTTP 200; `ETag: "1"`. Returns the **complete POST response resource**, with
discount 25, remark empty, grandTotalAmount `{ "$numberDecimal": "315.00" }`,
version 1 and a new updatedAt. The number and createdAt remain unchanged.
A complete PATCH response example is in `examples/patch-response.json`.

Only changed fields need sending. To edit service lines, send the entire service
array in the same shape as POST, including decimal strings. Never submit an
unfiltered GET response as a PATCH payload. Keep the returned version for the
next mutation. A stale version returns 409: reload and let the user reconcile
changes instead of automatically overwriting newer data.

### DELETE request and response

`DELETE /api/v1/client/quotations/68ad00000000000000000003?expectedVersion=1`

No body. expectedVersion is required in the query and must be a nonnegative
integer. This permanently deletes the quotation. Confirm the user's intent in
the UI. HTTP 200:

```json
{
  "data": { "id": "68ad00000000000000000003", "deleted": true },
  "meta": { "correlationId": "example-correlation-id" }
}
```

## Errors (all routes)

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "The quotation request is invalid.",
    "details": [{ "field": "customerName", "issue": "\"customerName\" is required" }]
  },
  "meta": { "correlationId": "example-correlation-id" }
}
```

| HTTP | Code | Meaning / UI behavior |
| --- | --- | --- |
| 401 | AUTHENTICATION_REQUIRED (or existing authentication error) | Sign in again using the existing auth flow. |
| 403 | FORBIDDEN | ADMIN access required. |
| 422 | VALIDATION_FAILED | Show field errors; includes invalid IDs, query fields, missing versions, generated fields and malformed money. |
| 404 | CLIENT_NOT_FOUND | Selected client no longer exists. |
| 422 | QUOTATION_COMPANY_MISMATCH | Company missing or does not belong to client. |
| 422 | QUOTATION_TRN_MISMATCH | POST TRN does not match the selected company, including a missing company TRN. |
| 404 | CLIENT_QUOTATION_NOT_FOUND | Record missing/deleted, including an invoice ID used on a quotation route. |
| 409 | VERSION_CONFLICT | Stale PATCH/DELETE, concurrent save, or generated-number collision. Reload before another mutation. |
| 500 | Existing global server error contract | Show a generic failure with correlationId. |

details may be empty. Use error.code for branching, not message text. The existing
global middleware also handles malformed JSON and rate limiting.

## Frontend implementation checklist

1. Add a separate quotations route, list, create/edit form and API service under
   the frontend quotations folder; reuse existing invoice components.
2. Use list `_id` in routes and `quotationId` only for display.
3. Populate client/company selectors from existing client APIs. Prefill trnNo
   from the selected company; block creation until it has a TRN.
4. Fetch detail before editing/deleting. Extract populated IDs; preserve version.
5. Build allow-listed POST/PATCH bodies; convert editable money back to strings.
6. Handle loading, empty results, validation, missing records and version conflicts.
7. Refresh the list after successful create/edit/delete; retain returned version.

Machine-readable examples for every request/response are in `examples/`.
