/**
 * What a remission gives a turn request: its number, the weight printed on it and the address it goes to.
 * Pure helpers shared by the AI reading, the forms and the commands.
 */
import { collapseWhitespace } from "@/modules/shared/domain/search-key";

const MAX_NUMBER_LENGTH = 40;
/** The heaviest load a request may carry, in kilograms (100 tons). */
export const MAX_WEIGHT_KG = 100_000;

/**
 * The remission number as stored: series and number joined by a dash, uppercase ("CEM - 320" is "CEM-320",
 * "rm3 38704" is "RM3-38704"). Digits are kept exactly as written. Null when nothing usable is left.
 */
export function normalizeRemissionNumber(raw: string): string | null {
  const text = raw
    .toUpperCase()
    .replace(/[‐-―−]/g, "-")
    .replace(/[^A-Z0-9\s-]/g, "")
    .trim();
  const match = /^([A-Z0-9]+?)[\s-]+([A-Z0-9]+(?:[\s-]+[A-Z0-9]+)*)$/.exec(text);
  const joined = match ? `${match[1]}-${match[2].replace(/[\s-]+/g, "-")}` : text.replace(/[\s-]+/g, "");
  if (!/[A-Z0-9]/.test(joined) || joined.length > MAX_NUMBER_LENGTH) return null;
  return joined;
}

const US_NUMBER = /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/;
const CO_NUMBER = /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/;
const PLAIN_NUMBER = /^\d+(?:[.,]\d+)?$/;

/**
 * Kilograms from what is printed or typed: "4,200.00" (the remissions' own format), "4.200,5" (the
 * Colombian one) or a plain "4200". A lone separator followed by exactly three digits is a thousands
 * separator. Null when blank, not a positive number or above 100 tons.
 */
export function parseWeightKg(raw: string): number | null {
  const text = raw.replace(/kgs?\.?/i, "").replace(/\s+/g, "");
  let value: number;
  if (US_NUMBER.test(text)) value = Number(text.replace(/,/g, ""));
  else if (CO_NUMBER.test(text)) value = Number(text.replace(/\./g, "").replace(",", "."));
  else if (PLAIN_NUMBER.test(text)) value = Number(text.replace(",", "."));
  else return null;
  return Number.isFinite(value) && value > 0 && value <= MAX_WEIGHT_KG ? value : null;
}

/** Tons with three decimals (the storage precision) from kilograms. */
export function kgToTons(kg: number): number {
  return Math.round(kg) / 1000;
}

/** Kilograms from stored tons. */
export function tonsToKg(tons: number): number {
  return Math.round(tons * 1000);
}

/** Lowercase, without accents, one space between words: how two addresses are compared. */
export function normalizeAddress(text: string): string {
  return collapseWhitespace(text.normalize("NFD").replace(/\p{Diacritic}/gu, "")).toLowerCase();
}

/** The addresses without repeats under the normalized comparison, keeping the first spelling and the order. */
export function distinctAddresses(addresses: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const address of addresses) {
    const key = normalizeAddress(address);
    if (key === "" || seen.has(key)) continue;
    seen.add(key);
    result.push(collapseWhitespace(address));
  }
  return result;
}

/** "2 h", "2 h 30 min", "45 min". */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}
