/**
 * What a cotero is paid by (the ton or the bag, "bulto") and what a receipt is paid by (those two, or a fixed
 * value for a one-off job), and how each quantity is written.
 */
import { formatDecimal } from "@/modules/shared/domain/decimal";

/** What a cotero profile can be paid by: never a fixed value (that is decided receipt by receipt). */
export const PAY_UNITS = ["ton", "bag"] as const;
export type CoteroPayUnit = (typeof PAY_UNITS)[number];
/** The unit of a cotero profile or of an import header (same as `CoteroPayUnit`). */
export type PayUnit = CoteroPayUnit;

export const DEFAULT_PAY_UNIT: CoteroPayUnit = "ton";

export const isPayUnit = (value: string): value is CoteroPayUnit => (PAY_UNITS as readonly string[]).includes(value);

/** What a receipt can be paid by: its quantity in tons or bags, or "fixed" (a flat amount with no quantity). */
export const RECEIPT_PAY_UNITS = [...PAY_UNITS, "fixed"] as const;
export type ReceiptPayUnit = (typeof RECEIPT_PAY_UNITS)[number];

export const isReceiptPayUnit = (value: string): value is ReceiptPayUnit => (RECEIPT_PAY_UNITS as readonly string[]).includes(value);

/** The label of the unit as a charge basis ("Cobra por: Toneladas"). */
export const PAY_UNIT_LABELS: Record<CoteroPayUnit, string> = { ton: "Toneladas", bag: "Bultos" };

/** The label of a receipt's unit; a fixed value is written as such where a quantity would go. */
export const RECEIPT_PAY_UNIT_LABELS: Record<ReceiptPayUnit, string> = { ...PAY_UNIT_LABELS, fixed: "Valor fijo" };

/** "33,213 t": decimal comma, no trailing zeros, up to three decimals. */
export const formatTons = (tons: number): string => `${formatDecimal(tons, 3)} t`;

/** "1.250 bultos", "153,5 bultos" (one decimal at most, no trailing ",0"; "1 bulto"). */
export const formatBags = (bags: number): string => `${formatDecimal(bags, 1)} ${bags === 1 ? "bulto" : "bultos"}`;

/**
 * Tons and bags are never added together: "480,2 t · 1.250 bultos", a zero part left out ("0 t" when both are).
 * Fixed-value receipts have no quantity: they are only counted ("2 de valor fijo").
 */
export function formatQuantities({ tons, bags, fixed = 0 }: { tons: number; bags: number; fixed?: number }): string {
  const parts = [tons > 0 ? formatTons(tons) : null, bags > 0 ? formatBags(bags) : null, fixed > 0 ? `${fixed} de valor fijo` : null].filter(
    (part) => part !== null,
  );
  return parts.length === 0 ? formatTons(0) : parts.join(" · ");
}

/** What a receipt is paid by, and the tons it also carries (only a bag receipt may carry them besides). */
export function receiptQuantity(receipt: { payUnit: ReceiptPayUnit; tons: number | null; bags: number | null }): { main: string; extra: string | null } {
  if (receipt.payUnit === "fixed") return { main: RECEIPT_PAY_UNIT_LABELS.fixed, extra: null };
  if (receipt.payUnit === "bag") {
    return { main: formatBags(receipt.bags ?? 0), extra: receipt.tons !== null ? formatTons(receipt.tons) : null };
  }
  return { main: formatTons(receipt.tons ?? 0), extra: null };
}
