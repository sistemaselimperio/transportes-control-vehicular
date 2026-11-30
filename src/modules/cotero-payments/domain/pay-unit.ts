/** What a cotero is paid by: the ton or the bag ("bulto"), and how each quantity is written. */
import { formatDecimal } from "@/modules/shared/domain/decimal";

export const PAY_UNITS = ["ton", "bag"] as const;
export type PayUnit = (typeof PAY_UNITS)[number];

export const DEFAULT_PAY_UNIT: PayUnit = "ton";

export const isPayUnit = (value: string): value is PayUnit => (PAY_UNITS as readonly string[]).includes(value);

/** The label of the unit as a charge basis ("Cobra por: Toneladas"). */
export const PAY_UNIT_LABELS: Record<PayUnit, string> = { ton: "Toneladas", bag: "Bultos" };

/** "33,213 t": decimal comma, no trailing zeros, up to three decimals. */
export const formatTons = (tons: number): string => `${formatDecimal(tons, 3)} t`;

/** "1.250 bultos", "153,5 bultos" (one decimal at most, no trailing ",0"; "1 bulto"). */
export const formatBags = (bags: number): string => `${formatDecimal(bags, 1)} ${bags === 1 ? "bulto" : "bultos"}`;

/** Tons and bags are never added together: "480,2 t · 1.250 bultos", a zero part left out ("0 t" when both are). */
export function formatQuantities({ tons, bags }: { tons: number; bags: number }): string {
  const parts = [tons > 0 ? formatTons(tons) : null, bags > 0 ? formatBags(bags) : null].filter((part) => part !== null);
  return parts.length === 0 ? formatTons(0) : parts.join(" · ");
}

/** What a receipt is paid by, and the tons it also carries (only a bag receipt may carry them besides). */
export function receiptQuantity(receipt: { payUnit: PayUnit; tons: number | null; bags: number | null }): { main: string; extra: string | null } {
  if (receipt.payUnit === "bag") {
    return { main: formatBags(receipt.bags ?? 0), extra: receipt.tons !== null ? formatTons(receipt.tons) : null };
  }
  return { main: formatTons(receipt.tons ?? 0), extra: null };
}
