/**
 * One import is one cotero: the person under review is resolved once from what the AI read (or left
 * empty for a receipt typed by hand) and forced onto every receipt of the import.
 */
import { canonicalName, normalizeDocument } from "./cotero-identity";
import type { PayUnit, ReceiptPayUnit } from "./pay-unit";
import { isRealIsoDate, type DraftIssue, type ReceiptDraft } from "./receipt-rules";
import type { CoteroProfileRow } from "./settlement-rows";

/** The cotero of an import as the header shows it: free text, so it can be edited. */
export interface ImportCotero {
  name: string;
  document: string;
  /** What this cotero is paid by: forced onto every receipt of the import and remembered when it is saved. */
  payUnit: PayUnit;
}

export const EMPTY_IMPORT_COTERO: ImportCotero = { name: "", document: "", payUnit: "ton" };

/** The stored profile of a cédula (its document, or its `doc:` key), or null. */
export function findProfileByDocument(document: string, profiles: readonly CoteroProfileRow[]): CoteroProfileRow | null {
  const digits = normalizeDocument(document);
  if (digits === null) return null;
  return profiles.find((p) => normalizeDocument(p.document) === digits || p.key === `doc:${digits}`) ?? null;
}

/**
 * Name: the first receipt's (the first non-blank one when that is blank). Cédula: the first valid one.
 * A cédula that belongs to a known cotero brings that cotero's stored name and pay unit instead of what was
 * read; for an unknown one the unit is the one the sheets show (bags when any receipt was read in bags).
 */
export function resolveImportCotero(
  drafts: readonly ReceiptDraft[],
  profiles: readonly CoteroProfileRow[],
): ImportCotero & { known: boolean } {
  const read = drafts.map((d) => canonicalName(d.coteroName)).find((name) => name !== "") ?? "";
  const document = drafts.map((d) => normalizeDocument(d.coteroDocument)).find((d) => d !== null) ?? "";
  const profile = findProfileByDocument(document, profiles);
  const sheetUnit: PayUnit = drafts.some((d) => d.payUnit === "bag") ? "bag" : "ton";
  return { name: profile ? profile.name : read, document, known: profile !== null, payUnit: profile ? profile.payUnit : sheetUnit };
}

/**
 * The draft with the import's cotero (and the unit it is paid by) written over whatever it had. A receipt
 * marked as a fixed value keeps it: the header's unit is the cotero's, and that receipt is paid apart from it.
 */
export const applyImportCotero = (draft: ReceiptDraft, cotero: ImportCotero): ReceiptDraft => ({
  ...draft,
  coteroName: cotero.name,
  coteroDocument: cotero.document,
  payUnit: draft.payUnit === "fixed" ? "fixed" : cotero.payUnit,
});

export interface ReadUnitWarning {
  message: string;
  /** The button that makes the header (so the whole import) agree with the sheet. */
  switchLabel: string;
  switchTo: PayUnit;
}

/**
 * A sheet whose unit box says one thing while the header says another is worth a (non-blocking) warning
 * with a way to switch the header. A sheet that shows no unit (or a fixed value) never warns.
 */
export function readUnitWarning(readUnit: ReceiptPayUnit | null, headerUnit: PayUnit): ReadUnitWarning | null {
  // A fixed value is no unit of the sheet to compare with the cotero's.
  if (readUnit === null || readUnit === "fixed" || readUnit === headerUnit) return null;
  return readUnit === "bag"
    ? { message: "La hoja dice bultos; este cotero cobra por tonelada.", switchLabel: "Cobra por bultos", switchTo: "bag" }
    : { message: "La hoja dice toneladas; este cotero cobra por bultos.", switchLabel: "Cobra por toneladas", switchTo: "ton" };
}

/** What is wrong with the header: a missing name or an unreadable (but written) cédula. */
export function importCoteroIssues(cotero: ImportCotero): DraftIssue[] {
  const issues: DraftIssue[] = [];
  if (canonicalName(cotero.name) === "") issues.push({ field: "coteroName", kind: "missing" });
  if (cotero.document.trim() !== "" && normalizeDocument(cotero.document) === null) issues.push({ field: "coteroDocument", kind: "invalid" });
  return issues;
}

/** Earliest and latest valid date of the drafts; null when none has one. */
export function importDateRange(drafts: readonly ReceiptDraft[]): { from: string; to: string } | null {
  const dates = drafts.map((d) => d.date.trim()).filter(isRealIsoDate).sort();
  return dates.length === 0 ? null : { from: dates[0], to: dates[dates.length - 1] };
}
