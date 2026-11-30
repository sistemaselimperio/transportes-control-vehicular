import { describe, expect, it } from "vitest";
import { applyImportCotero, importCoteroIssues, importDateRange, readUnitWarning, resolveImportCotero } from "./import-cotero";
import { emptyDraft, type ReceiptDraft } from "./receipt-rules";
import type { CoteroProfileRow } from "./settlement-rows";

const draft = (over: Partial<ReceiptDraft> = {}): ReceiptDraft => ({ ...emptyDraft("2026-11-10"), ...over });

const profile = (over: Partial<CoteroProfileRow> = {}): CoteroProfileRow => ({
  key: "doc:1056507092",
  name: "Juan Pérez",
  document: "1056507092",
  paymentMethod: null,
  paymentAccount: null,
  payUnit: "ton",
  ...over,
});

describe("resolveImportCotero", () => {
  it("is empty without receipts", () => {
    expect(resolveImportCotero([], [])).toEqual({ name: "", document: "", known: false, payUnit: "ton" });
  });

  it("takes the name of the first receipt and the cédula of the first one that has a valid one", () => {
    const result = resolveImportCotero(
      [draft({ coteroName: "Juan Perez", coteroDocument: "" }), draft({ coteroName: "Otro", coteroDocument: "1.056.507.092" })],
      [],
    );
    expect(result).toEqual({ name: "Juan Perez", document: "1056507092", known: false, payUnit: "ton" });
  });

  it("falls back to the first non-blank name when the first receipt has none", () => {
    const result = resolveImportCotero([draft({ coteroName: "  " }), draft({ coteroName: "  Juan   Perez " })], []);
    expect(result.name).toBe("Juan Perez");
  });

  it("ignores an invalid cédula", () => {
    const result = resolveImportCotero([draft({ coteroName: "Juan", coteroDocument: "12" }), draft({ coteroDocument: "9988776" })], []);
    expect(result.document).toBe("9988776");
  });

  it("uses the stored name of a known cotero (by document)", () => {
    const result = resolveImportCotero([draft({ coteroName: "Juan Perez", coteroDocument: "1056507092" })], [profile()]);
    expect(result).toEqual({ name: "Juan Pérez", document: "1056507092", known: true, payUnit: "ton" });
  });

  it("recognizes a profile by its doc: key when its document column is empty", () => {
    const result = resolveImportCotero([draft({ coteroName: "x", coteroDocument: "1056507092" })], [profile({ document: null })]);
    expect(result).toMatchObject({ name: "Juan Pérez", known: true });
  });

  it("does not take a profile without a matching cédula", () => {
    const result = resolveImportCotero([draft({ coteroName: "Juan Perez", coteroDocument: "" })], [profile()]);
    expect(result).toEqual({ name: "Juan Perez", document: "", known: false, payUnit: "ton" });
  });

  it("charges by the unit of a known cotero, whatever the sheets say", () => {
    const sheet = draft({ coteroDocument: "1056507092", payUnit: "bag" });
    expect(resolveImportCotero([sheet], [profile({ payUnit: "ton" })]).payUnit).toBe("ton");
    expect(resolveImportCotero([draft({ coteroDocument: "1056507092" })], [profile({ payUnit: "bag" })]).payUnit).toBe("bag");
  });

  it("takes the unit the sheets show for an unknown cotero: bags when any receipt was read in bags", () => {
    expect(resolveImportCotero([draft(), draft({ payUnit: "bag" })], []).payUnit).toBe("bag");
    expect(resolveImportCotero([draft(), draft()], []).payUnit).toBe("ton");
  });

  it("never takes fixed as the unit of the cotero", () => {
    expect(resolveImportCotero([draft({ payUnit: "fixed" })], []).payUnit).toBe("ton");
    expect(resolveImportCotero([draft({ payUnit: "fixed" }), draft({ payUnit: "bag" })], []).payUnit).toBe("bag");
  });
});

describe("applyImportCotero", () => {
  it("overrides the name and cédula of the draft", () => {
    const result = applyImportCotero(draft({ coteroName: "Otro", coteroDocument: "111" }), { name: "Juan", document: "1056507092", payUnit: "ton" });
    expect(result).toMatchObject({ coteroName: "Juan", coteroDocument: "1056507092" });
  });

  it("forces the pay unit of the import onto the receipt", () => {
    const cotero = { name: "Juan", document: "", payUnit: "bag" as const };
    expect(applyImportCotero(draft({ payUnit: "ton" }), cotero).payUnit).toBe("bag");
    expect(applyImportCotero(draft({ payUnit: "bag" }), { ...cotero, payUnit: "ton" }).payUnit).toBe("ton");
  });

  it("leaves a fixed-value receipt fixed, whatever the header charges by", () => {
    const cotero = { name: "Juan", document: "", payUnit: "bag" as const };
    expect(applyImportCotero(draft({ payUnit: "fixed" }), cotero)).toMatchObject({ payUnit: "fixed", coteroName: "Juan" });
  });
});

describe("importCoteroIssues", () => {
  it("requires a name and accepts a blank cédula", () => {
    expect(importCoteroIssues({ name: " ", document: "", payUnit: "ton" })).toEqual([{ field: "coteroName", kind: "missing" }]);
    expect(importCoteroIssues({ name: "Juan", document: "", payUnit: "ton" })).toEqual([]);
  });

  it("flags an unreadable cédula", () => {
    expect(importCoteroIssues({ name: "Juan", document: "12", payUnit: "ton" })).toEqual([{ field: "coteroDocument", kind: "invalid" }]);
  });
});

describe("importDateRange", () => {
  it("is the earliest and latest valid date", () => {
    expect(importDateRange([draft({ date: "2026-11-12" }), draft({ date: "2026-11-03" }), draft({ date: "" }), draft({ date: "2026-13-40" })])).toEqual({
      from: "2026-11-03",
      to: "2026-11-12",
    });
  });

  it("is a single day when all the dates are the same", () => {
    expect(importDateRange([draft({ date: "2026-11-03" })])).toEqual({ from: "2026-11-03", to: "2026-11-03" });
  });

  it("is null without valid dates", () => {
    expect(importDateRange([draft({ date: "" })])).toBeNull();
  });
});

describe("readUnitWarning", () => {
  it("is null when the sheet shows no unit or the same one as the header", () => {
    expect(readUnitWarning(null, "ton")).toBeNull();
    expect(readUnitWarning("ton", "ton")).toBeNull();
    expect(readUnitWarning("bag", "bag")).toBeNull();
  });

  it("never warns about a sheet read as a fixed value", () => {
    expect(readUnitWarning("fixed", "ton")).toBeNull();
    expect(readUnitWarning("fixed", "bag")).toBeNull();
  });

  it("says the sheet reads bags while the cotero is paid per ton, and offers the switch", () => {
    expect(readUnitWarning("bag", "ton")).toEqual({
      message: "La hoja dice bultos; este cotero cobra por tonelada.",
      switchLabel: "Cobra por bultos",
      switchTo: "bag",
    });
  });

  it("says the sheet reads tons while the cotero is paid per bag, and offers the switch", () => {
    expect(readUnitWarning("ton", "bag")).toEqual({
      message: "La hoja dice toneladas; este cotero cobra por bultos.",
      switchLabel: "Cobra por toneladas",
      switchTo: "ton",
    });
  });
});
