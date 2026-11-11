# Profit and Loss Expense APIs

## List expenses

`GET /api/v1/profit-loss/expense`

Requires an authenticated, active `ADMIN`. No request body is needed.

| Query parameter | Default | Validation |
| --- | --- | --- |
| `page` | `1` | Integer, 1 through 90071992547409 |
| `limit` | `50` | Integer, 1 through 100 |
| `search` | omitted | Trimmed literal substring of `expenseTitle`, case-insensitive, up to 200 characters |
| `expenseCategory` | omitted | Exact category from the enum below |
| `month` | omitted | Integer, 1 through 12; requires `year` |
| `year` | omitted | Integer, 2000 through 9999; requires `month` |

Filters combine with AND. Omit month and year to list all periods. Monthly
filtering uses `expenseDate`, falling back to `createdAt` for missing/null dates,
from the UTC month start (inclusive) to the next month start (exclusive).
Results sort by `expenseDate` descending, `createdAt` descending, then `id`
ascending. Unknown query parameters are rejected.

Example: `GET /api/v1/profit-loss/expense?page=1&limit=50&search=rent&expenseCategory=Office%20Rent%20%26%20Utilities&month=8&year=2026`

`200 OK`:

```json
{
  "data": [
    {
      "id": "68ad00000000000000000001",
      "expenseTitle": "August office rent",
      "expenseCategory": "Office Rent & Utilities",
      "expenseAmount": { "$numberDecimal": "12500.00" },
      "expenseDate": "2026-08-30T00:00:00.000Z",
      "version": 0,
      "createdAt": "2026-08-30T10:00:00.000Z",
      "updatedAt": "2026-08-30T10:00:00.000Z"
    }
  ],
  "page": { "page": 1, "limit": 50, "total": 1, "totalPages": 1 },
  "meta": { "correlationId": "opaque-correlation-id" }
}
```

Other stored optional expense fields are also returned. Empty results return
`data: []`; with no matches, `total` and `totalPages` are both `0`.

## Delete an expense

`DELETE /api/v1/profit-loss/expense/:expenseId`

Requires an authenticated, active `ADMIN`. The path identifier must be 24 hex
characters. No request body is needed. This permanently removes the record,
so it no longer contributes to subsequent Profit and Loss reports.

Example: `DELETE /api/v1/profit-loss/expense/68ad00000000000000000001`

`200 OK`:

```json
{
  "data": { "id": "68ad00000000000000000001" },
  "meta": { "correlationId": "opaque-correlation-id" }
}
```

Both routes return `422 VALIDATION_FAILED` for invalid input, `401` for missing
or invalid authentication, and `403` for a forbidden role. Deleting a missing
or already deleted record returns `404 EXPENSE_NOT_FOUND`:

```json
{
  "error": { "code": "EXPENSE_NOT_FOUND", "message": "Expense not found.", "details": [] },
  "meta": { "correlationId": "opaque-correlation-id" }
}
```

## Endpoint

`POST /api/v1/profit-loss/expense`

The endpoint requires an authenticated, active `ADMIN`. It accepts an
`application/json` body, rejects unknown fields, and creates one Expense.

## Request Fields

| Field | Required | Validation |
| --- | --- | --- |
| `expenseTitle` | Yes | Trimmed string, 1-200 characters |
| `expenseCategory` | Yes | Exact value from the Expense category enum |
| `expenseAmount` | No | Non-negative decimal string with at most two decimal places |
| `expenseDate` | No | Valid date in `YYYY-MM-DD` format |
| `paymentMethod` | No | Exact value from the payment-method enum |
| `vendorName` | No | Trimmed string, 1-200 characters |
| `receiptReference` | No | Trimmed string, 1-200 characters |
| `notes` | No | Trimmed string, 1-2,000 characters |

Expense categories:

- `Government & Authority Fees`
- `Typing & Amer Centers`
- `PRO Processing & Courier`
- `Office Rent & Utilities`
- `Software & Cloud Tools`
- `Salaries & Professional Fees`
- `Miscellaneous Operations`

Payment methods:

- `Bank Transfer / Online`
- `Corporate Credit Card`
- `Cash / Petty Cash`
- `PRO Reimbursement`

## JavaScript Example

```js
const response = await fetch("/api/v1/profit-loss/expense", {
  method: "POST",
  credentials: "include",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    expenseTitle: "August office rent",
    expenseCategory: "Office Rent & Utilities",
    expenseAmount: "12500.00",
    expenseDate: "2026-08-30",
    paymentMethod: "Bank Transfer / Online",
    vendorName: "Example Properties LLC",
    receiptReference: "RENT-2026-08",
    notes: "Office rent for August 2026"
  })
});

const result = await response.json();
```

## Success Response

The endpoint returns `201 Created`, `Location` pointing to the created Expense,
and an `ETag` containing its version.

```json
{
  "data": {
    "id": "68ad00000000000000000001",
    "expenseTitle": "August office rent",
    "expenseCategory": "Office Rent & Utilities",
    "expenseAmount": { "$numberDecimal": "12500.00" },
    "expenseDate": "2026-08-30T00:00:00.000Z",
    "paymentMethod": "Bank Transfer / Online",
    "vendorName": "Example Properties LLC",
    "receiptReference": "RENT-2026-08",
    "notes": "Office rent for August 2026",
    "version": 0,
    "createdAt": "2026-08-30T10:00:00.000Z",
    "updatedAt": "2026-08-30T10:00:00.000Z"
  },
  "meta": {
    "correlationId": "opaque-correlation-id"
  }
}
```

Invalid input returns `422 VALIDATION_FAILED` using the standard error
envelope.
