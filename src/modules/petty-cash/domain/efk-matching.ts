/**
 * Matching of the EFK vouchers of SysCafé (the accounting system) with the expenses registered in the
 * petty cash. The office creates the EFK after the user registered the expense, one expense per plate,
 * so one EFK may cover several expenses whose values add up to the EFK value. Pure functions only.
 */
import type { IsoDate } from "@/modules/shared/domain/dates";
import { normalizeNit } from "./nit";

/** Colombian car plate (ABC-123) or motorcycle plate (ABC-12D), not part of a longer word or number. */
const PLATE = /(?<![A-Z0-9])([A-Z]{3})-?(\d{3}|\d{2}[A-Z])(?![A-Z0-9])/g;

/** The plates written in a text, uppercase as "ABC-123", without repeats and in order of appearance. */
export function extractPlates(text: string): string[] {
  const found: string[] = [];
  for (const m of text.toUpperCase().matchAll(PLATE)) {
    const plate = `${m[1]}-${m[2]}`;
    if (!found.includes(plate)) found.push(plate);
  }
  return found;
}

/** An expense's vehicle label may be typed with spaces ("ABC 123"): try it as is, then compacted. */
function labelPlates(label: string | null): string[] {
  if (!label) return [];
  const direct = extractPlates(label);
  return direct.length > 0 ? direct : extractPlates(label.replace(/[\s.]+/g, ""));
}

/** Every plate of an expense: its primary one (the label) plus the extra vehicles it was shared with. */
function expensePlates(expense: { vehicleLabel: string | null; extraVehicles?: readonly string[] }): string[] {
  const all = [...labelPlates(expense.vehicleLabel), ...(expense.extraVehicles ?? []).flatMap(labelPlates)];
  return all.filter((p, i) => all.indexOf(p) === i);
}

/** SysCafé numbers its vouchers with leading zeros ("0000003659"); the app stores and shows "3659". */
export function normalizeEfkNumber(raw: string): string {
  const digits = raw.trim().replace(/^0+(?=\d)/, "");
  return digits === "" ? "0" : digits;
}

/** The expense NIT equals the EFK NIT, or is it plus exactly one trailing check digit (the expense may store the DV). */
export function nitsMatch(expenseNit: string | null, efkNit: string): boolean {
  if (!expenseNit) return false;
  const expense = normalizeNit(expenseNit);
  const efk = normalizeNit(efkNit);
  if (expense === "" || efk === "") return false;
  return expense === efk || (expense.length === efk.length + 1 && expense.startsWith(efk));
}

/**
 * Whether an expense looks like part of an EFK (same supplier, and at least one of its plates, primary or
 * extra, when the EFK has any): what the reconciliation screen preselects for a person to confirm.
 */
export function expenseFitsEfk(
  efk: { nit: string; plates: readonly string[] },
  expense: { nit: string | null; vehicleLabel: string | null; extraVehicles?: readonly string[] },
): boolean {
  if (!nitsMatch(expense.nit, efk.nit)) return false;
  return efk.plates.length === 0 || expensePlates(expense).some((p) => efk.plates.includes(p));
}

export interface EfkHeader {
  /** Without leading zeros. */
  number: string;
  date: IsoDate;
  nit: string;
  value: number;
  plates: readonly string[];
  annulled: boolean;
  recordedAt: Date | null;
}

/** An expense that may be the one an EFK paid. */
export interface EfkCandidate {
  id: number;
  nit: string | null;
  value: number | null;
  vehicleLabel: string | null;
  /** Plates of the other vehicles the expense is shared with (the primary one is `vehicleLabel`). */
  extraVehicles?: readonly string[];
  efk: string | null;
  createdAt: Date;
}

export type EfkReviewReason = "annulled" | "no-candidates" | "ambiguous" | "no-exact-sum" | "too-many-candidates";

export type EfkMatch = { kind: "linked"; expenseIds: number[] } | { kind: "review"; reason: EfkReviewReason };

/** How many days before the EFK date an expense may have been registered. */
export const EFK_LOOKBACK_DAYS = 15;

/** More candidates than this is not searched: the match goes to a person. */
export const MAX_EFK_CANDIDATES = 12;

const DAY_MS = 86_400_000;
/** Colombia has no daylight saving time: the dates of SysCafé are Bogotá local time (UTC-5). */
const BOGOTA = "-05:00";

/** The period in which an expense registered in the app can be the one an EFK paid. */
export function efkLinkWindow(efk: Pick<EfkHeader, "date" | "recordedAt">): { from: Date; to: Date } {
  const from = new Date(new Date(`${efk.date}T00:00:00.000${BOGOTA}`).getTime() - EFK_LOOKBACK_DAYS * DAY_MS);
  const to = efk.recordedAt ?? new Date(`${efk.date}T23:59:59.999${BOGOTA}`);
  return { from, to };
}

/** The non-empty subsets of `items` whose values add up to `target`, each as the ids it holds (at most two are needed to tell ambiguity). */
function exactSubsets(items: ReadonlyArray<{ id: number; value: number }>, target: number): number[][] {
  const found: number[][] = [];
  const total = 1 << items.length;
  for (let mask = 1; mask < total && found.length < 2; mask++) {
    let sum = 0;
    for (let i = 0; i < items.length; i++) if (mask & (1 << i)) sum += items[i].value;
    if (sum !== target) continue;
    found.push(items.filter((_, i) => mask & (1 << i)).map((item) => item.id));
  }
  return found;
}

/**
 * Decides which expenses an EFK paid. Only an unambiguous result links: with plates, exactly one set of
 * expenses of those plates adds up to the EFK value; without plates, exactly one expense has that value.
 * Anything else (several sets, none, too many candidates, an annulled EFK) goes to review.
 */
export function matchEfk(efk: EfkHeader, candidates: readonly EfkCandidate[]): EfkMatch {
  if (efk.annulled) return { kind: "review", reason: "annulled" };

  const { from, to } = efkLinkWindow(efk);
  const eligible = candidates.filter(
    (c): c is EfkCandidate & { value: number } =>
      c.value !== null &&
      (c.efk ?? "").trim() === "" &&
      nitsMatch(c.nit, efk.nit) &&
      c.createdAt >= from &&
      c.createdAt <= to,
  );

  const withPlates = efk.plates.length > 0;
  const pool = withPlates ? eligible.filter((c) => expensePlates(c).some((p) => efk.plates.includes(p))) : eligible;
  if (pool.length === 0) return { kind: "review", reason: "no-candidates" };
  if (pool.length > MAX_EFK_CANDIDATES) return { kind: "review", reason: "too-many-candidates" };

  const sets = withPlates
    ? exactSubsets(pool, efk.value)
    : pool.filter((c) => c.value === efk.value).map((c) => [c.id]);
  if (sets.length === 0) return { kind: "review", reason: "no-exact-sum" };
  if (sets.length > 1) return { kind: "review", reason: "ambiguous" };
  return { kind: "linked", expenseIds: sets[0] };
}
