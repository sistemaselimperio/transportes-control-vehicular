import { describe, expect, it } from "vitest";
import type { DocumentCompany } from "./document-types";
import { defaultLogoRef, isEditableHistory, parseSnapshot, planHistoryDownload } from "./history-snapshot";

const company = (id: string, name: string, logoPath: string | null): DocumentCompany => ({ id, name, nit: null, logoPath, legalRepresentative: null, address: null, city: null });
const A = "7d6b28d9-5e3b-4640-ba37-8da21a421604";
const ctx = { companies: [company(A, "Transportes El Imperio SAS", "/logo/a"), company("b", "Sin logo", null)], isleroLogoUrl: "/logo/islero" };

describe("defaultLogoRef", () => {
  it("names the logo the generator drew by default", () => {
    expect(defaultLogoRef({ isIslero: true, companyId: A })).toBe("islero");
    expect(defaultLogoRef({ isIslero: false, companyId: A })).toBe(A);
    expect(defaultLogoRef({ isIslero: false, companyId: null })).toBeNull();
  });
});

describe("parseSnapshot", () => {
  it("reads the input and the logo reference", () => {
    expect(parseSnapshot({ input: { a: 1 }, logoRef: "islero" })).toEqual({ input: { a: 1 }, hasInput: true, logoRef: "islero" });
  });
  it("tolerates null, junk and a missing input", () => {
    expect(parseSnapshot(null)).toBeNull();
    expect(parseSnapshot("x")).toBeNull();
    expect(parseSnapshot([])).toBeNull();
    expect(parseSnapshot({ logoRef: 4 })).toEqual({ input: undefined, hasInput: false, logoRef: null });
  });
});

describe("planHistoryDownload", () => {
  const base = { content: "Texto", companyName: "Transportes El Imperio SAS" };

  it("rebuilds a special document from its snapshot, with the logo it defines itself", () => {
    const input = { empresaId: A, nombre: "X" };
    const plan = planHistoryDownload({ ...base, kind: "dotacion", data: { input, logoRef: null } }, ctx);
    expect(plan).toEqual({ mode: "special", kind: "dotacion", input, logo: "/logo/a" });
  });

  it("uses the default logo of the snapshot for a special document that defines none (nómina)", () => {
    const plan = planHistoryDownload({ ...base, kind: "nomina", data: { input: { x: 1 }, logoRef: "islero" } }, ctx);
    expect(plan).toMatchObject({ mode: "special", kind: "nomina", logo: "/logo/islero" });
  });

  it("falls back to the text with the logo of the snapshot", () => {
    expect(planHistoryDownload({ ...base, kind: null, data: { logoRef: A } }, ctx)).toEqual({ mode: "text", text: "Texto", logo: "/logo/a" });
  });

  it("falls back to the text with the logo of the company by name for rows without a snapshot", () => {
    expect(planHistoryDownload({ ...base, kind: null, data: null }, ctx)).toEqual({ mode: "text", text: "Texto", logo: "/logo/a" });
    expect(planHistoryDownload({ content: "T", companyName: "Sin logo", kind: null, data: null }, ctx)).toEqual({ mode: "text", text: "T", logo: null });
    expect(planHistoryDownload({ content: "T", companyName: null, kind: null, data: null }, ctx)).toEqual({ mode: "text", text: "T", logo: null });
  });

  it("treats a special kind without input, or an unknown kind, as plain text", () => {
    expect(planHistoryDownload({ ...base, kind: "liquidacion", data: null }, ctx)).toMatchObject({ mode: "text" });
    expect(planHistoryDownload({ ...base, kind: "desconocido", data: { input: {}, logoRef: null } }, ctx)).toMatchObject({ mode: "text" });
  });
});

describe("isEditableHistory", () => {
  it("allows a liquidation that kept its input", () => {
    expect(isEditableHistory({ kind: "liquidacion", data: { input: { nombre: "A" }, logoRef: null } })).toBe(true);
  });

  it("refuses a liquidation of an old row without data or without input", () => {
    expect(isEditableHistory({ kind: "liquidacion", data: null })).toBe(false);
    expect(isEditableHistory({ kind: "liquidacion", data: { logoRef: null } })).toBe(false);
    expect(isEditableHistory({ kind: "liquidacion", data: { input: null, logoRef: null } })).toBe(false);
  });

  it("refuses any other kind, even with input", () => {
    expect(isEditableHistory({ kind: "dotacion", data: { input: {}, logoRef: null } })).toBe(false);
    expect(isEditableHistory({ kind: null, data: { input: {}, logoRef: null } })).toBe(false);
  });
});
