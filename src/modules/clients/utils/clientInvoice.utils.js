import { formatVatAmount, vatMinorUnits } from "./clientVat.utils.js";

export const UAE_EMIRATES = Object.freeze(["Abu Dhabi", "Dubai", "Sharjah", "Ajman", "Umm Al Quwain", "Ras Al Khaimah", "Fujairah"]);
export const UAE_CONTACT_PATTERN = /^(?:0|\+971|00971)(?:5[024568]\d{7}|[234679]\d{7})$/;

// Serializes invoice detail amounts as JSON numbers for frontend consumption.
// Uses a JSON copy to preserve model transforms without changing stored Decimal128 values.
export function serializeInvoiceDetail(invoice) {
  const data = invoice.toJSON();
  data.contactNo = data.contactNo ?? null;
  data.discount = data.discount ?? 0;
  data.remark = data.remark ?? null;
  for (const field of ["grandTotalTaxAmount", "grandTotalAmount"]) {
    if (data[field] != null) data[field] = Number(data[field].toString());
  }
  data.service = data.service.map((line) => {
    const result = { ...line };
    for (const field of ["govtRate", "servicePrice", "taxAmount", "grandTotal"]) {
      if (result[field] != null) result[field] = Number(result[field].toString());
    }
    return result;
  });
  return data;
}

// Validates AED amounts using the existing exact minor-unit policy.
// Rejects negative, non-finite and fractional-fils amounts.
export function isValidInvoiceAmount(value) {
  try { return vatMinorUnits(value) >= 0n; } catch { return false; }
}

// Sums supplied line tax and grand totals without floating-point arithmetic.
// Invalid or overflowing monetary values are rejected before persistence.
export function calculateInvoiceTotals(service, discount = 0) {
  if (!Array.isArray(service) || !service.length) throw new Error("Invoice must contain at least one service.");
  let tax = 0n;
  let total = 0n;
  for (const line of service) {
    if (!isValidInvoiceAmount(line.taxAmount) || !isValidInvoiceAmount(line.grandTotal)) throw new Error("Invalid service amount.");
    tax += vatMinorUnits(line.taxAmount);
    total += vatMinorUnits(line.grandTotal);
  }
  if (!isValidInvoiceDiscount(discount)) throw new Error("Discount must be a percentage from 0 to 100 with at most two decimals.");
  const discountedTotal = (total * (10000n - vatMinorUnits(discount)) + 5000n) / 10000n;
  const totals = { grandTotalTaxAmount: formatVatAmount(tax), grandTotalAmount: formatVatAmount(discountedTotal) };
  if (!Object.values(totals).every(isValidInvoiceAmount)) throw new Error("Invoice total exceeds the supported amount range.");
  return totals;
}

// Validates a percentage without rounding away excess precision.
// Basis points share the exact decimal parser used for invoice money.
export function isValidInvoiceDiscount(value) {
  return typeof value === "number" && Number.isFinite(value)
    && value >= 0 && value <= 100 && isValidInvoiceAmount(value);
}
