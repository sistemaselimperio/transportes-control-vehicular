/** Tariffs (per ton and per bag) with history, and what a receipt should be worth under the tariff of its day. */
import type { ReceiptPayUnit } from "./pay-unit";

/** The price of one unit from a day on; `T` carries the price field of its unit. */
interface DatedTariff {
  /** First day the price applies (ISO date). */
  validFrom: string;
}

export interface Tariff extends DatedTariff {
  /** Whole pesos per ton. */
  pricePerTon: number;
}

export interface BagTariff extends DatedTariff {
  /** Whole pesos per bag. */
  pricePerBag: number;
}

/** Both price histories: one global tariff per unit. */
export interface Tariffs {
  perTon: readonly Tariff[];
  perBag: readonly BagTariff[];
}

export const NO_TARIFFS: Tariffs = { perTon: [], perBag: [] };

/** The tariff in force on `date`: the latest one that started on or before it; null when none had. */
export function tariffInForce<T extends DatedTariff>(tariffs: readonly T[], date: string): T | null {
  let best: T | null = null;
  for (const tariff of tariffs) {
    if (tariff.validFrom <= date && (best === null || tariff.validFrom > best.validFrom)) best = tariff;
  }
  return best;
}

/** The quantity (tons or bags) times the price of one, in whole pesos. */
export function expectedAmount(quantity: number, unitPrice: number): number {
  return Math.round(quantity * unitPrice);
}

/** A written amount may differ from the expected one by up to this many pesos... */
export const AMOUNT_TOLERANCE_PESOS = 1000;
/** ...or by this share of the expected amount, whichever is larger. */
export const AMOUNT_TOLERANCE_RATIO = 0.01;

/** True when the written amount is further from the expected one than the tolerance allows. */
export function hasAmountMismatch(amount: number, expected: number): boolean {
  const tolerance = Math.max(AMOUNT_TOLERANCE_PESOS, Math.round(expected * AMOUNT_TOLERANCE_RATIO));
  return Math.abs(amount - expected) > tolerance;
}

export interface ReceiptFigures {
  /** Set for a receipt paid per ton; null for one paid per bag. */
  tariffPerTon: number | null;
  /** Set for a receipt paid per bag; null for one paid per ton. */
  tariffPerBag: number | null;
  expectedAmount: number | null;
  amountMismatch: boolean;
}

const NO_FIGURES: ReceiptFigures = { tariffPerTon: null, tariffPerBag: null, expectedAmount: null, amountMismatch: false };

/**
 * The tariff snapshot of a receipt: what it should be worth (its quantity in its own unit times the tariff
 * of that unit in force on its date) and whether the written amount agrees. The tons of a bag receipt are
 * information only: they never price it. A fixed value has no quantity or tariff: nothing to compare.
 */
export function receiptFigures(
  receipt: { date: string; payUnit: ReceiptPayUnit; tons: number | null; bags: number | null; amount: number },
  tariffs: Tariffs,
): ReceiptFigures {
  if (receipt.payUnit === "fixed") return NO_FIGURES;
  const quantity = receipt.payUnit === "bag" ? receipt.bags : receipt.tons;
  const price =
    receipt.payUnit === "bag" ? tariffInForce(tariffs.perBag, receipt.date)?.pricePerBag : tariffInForce(tariffs.perTon, receipt.date)?.pricePerTon;
  if (price === undefined) return NO_FIGURES;
  const snapshot = receipt.payUnit === "bag" ? { tariffPerTon: null, tariffPerBag: price } : { tariffPerTon: price, tariffPerBag: null };
  if (quantity === null) return { ...NO_FIGURES, ...snapshot };
  const expected = expectedAmount(quantity, price);
  return { ...snapshot, expectedAmount: expected, amountMismatch: hasAmountMismatch(receipt.amount, expected) };
}
