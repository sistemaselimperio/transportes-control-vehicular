import { parseDecimal } from "@/modules/shared/domain/decimal";

const KG_UNIT = /\b(kgs?|kilos?|kilogramos?)\b\.?/i;
const TON_UNIT = /\b(tons?|toneladas?|t)\b\.?/i;

/** No loaded truck carries more tons than this: a bare number above it was written in kilograms. */
const MAX_PLAUSIBLE_TONS = 100;
/** Dots or commas that only group thousands: "12.880", "1,234,567". */
const THOUSANDS_GROUPING = /^\d{1,3}([.,]\d{3})+$/;

/**
 * The tons of a cotero receipt, always in tons. The paper may say "33.213", "12.88 t" or "12.880 Kg":
 * with a kilogram unit the separators group thousands and the value is divided by 1.000; a bare number
 * above any plausible load is read as kilograms too. Rounded to three decimals; `null` when blank,
 * zero or not a number.
 */
export function parseTons(raw: string): number | null {
  const isKg = KG_UNIT.test(raw);
  const text = raw.replace(KG_UNIT, "").replace(TON_UNIT, "").replace(/\s+/g, "");
  if (text === "") return null;

  let value: number | null;
  if (isKg && THOUSANDS_GROUPING.test(text)) value = Number(text.replace(/[.,]/g, ""));
  else value = parseDecimal(text);
  if (value === null) return null;

  const tons = isKg || value > MAX_PLAUSIBLE_TONS ? value / 1000 : value;
  const rounded = Math.round(tons * 1000) / 1000;
  return rounded > 0 ? rounded : null;
}

/** The largest peso amount the database column holds. */
export const MAX_PESOS = 2_000_000_000;

/**
 * Pesos as handwritten: "$325'498", "$126.224", "1.250.000". Apostrophes, dots and commas group
 * thousands; one or two digits after the last separator are cents and dropped. Whole pesos, or `null`
 * when blank, zero, without digits or above `MAX_PESOS`.
 */
export function parseCop(raw: string): number | null {
  let text = raw.replace(/[$\s'’´`]/g, "");
  if (!/^[\d.,]+$/.test(text)) return null;
  text = text.replace(/[.,]\d{1,2}$/, "");
  const digits = text.replace(/[.,]/g, "");
  if (digits === "") return null;
  const value = Number(digits);
  return value > 0 && value <= MAX_PESOS ? value : null;
}

const BAG_UNIT = /\s*(bultos?|bto?s?|bls?|b)\.?\s*$/i;
/** More bags than a column holds (and than any receipt could mean). */
export const MAX_BAGS = 1_000_000;

/**
 * The bags of a cotero receipt: a positive number with at most one decimal (sheets count halves), with or
 * without its unit ("350", "350 bultos", "153.5", "153,5", "153 ½", "1.250", "1.250,5"). A lone dot or comma
 * followed by exactly three digits groups thousands ("1.250" is 1250); otherwise it is the decimal mark.
 * `null` when blank, zero, with more than one decimal digit or above `MAX_BAGS`.
 */
export function parseBags(raw: string): number | null {
  let text = raw.replace(BAG_UNIT, "").replace(/\s+/g, "");
  text = text.replace("½", ".5");
  if (text.startsWith(".")) text = `0${text}`;
  const match = /^(\d{1,3}(?:[.,]\d{3})+|\d+)(?:([.,])(\d))?$/.exec(text);
  if (match === null) return null;
  const [, whole, decimalMark, tenth] = match;
  const groupMarks = new Set(whole.match(/[.,]/g) ?? []);
  // One kind of thousands separator, and not the same one as the decimal mark ("1.250.5").
  if (groupMarks.size > 1 || (decimalMark !== undefined && groupMarks.has(decimalMark))) return null;
  const value = Number(`${whole.replace(/[.,]/g, "")}${tenth === undefined ? "" : `.${tenth}`}`);
  return value > 0 && value <= MAX_BAGS ? value : null;
}
