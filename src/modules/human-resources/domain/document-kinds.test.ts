import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DocumentCompany, DocumentEmployee } from "./document-types";
import { SIGNABLE_KINDS, SPECIAL_DOCUMENT_SPECS, findSignableSpec, findSpecialSpec, shareData, specLogoPath } from "./document-kinds";

const companies: DocumentCompany[] = [
  { id: "c-tra", name: "Transportes El Imperio SAS", nit: null, logoPath: "logos/tra.png", legalRepresentative: null, address: null, city: null },
  { id: "c-fab", name: "Fabian Páez", nit: "74439231-1", logoPath: "logos/fab.png", legalRepresentative: "FABIAN PAEZ", address: "CRA. 12 Nº 10-03", city: "Chiquinquirá" },
];
const employee = {
  id: "e1", fullName: "Luis Pineda", cedula: "1", companyId: "c-fab", position: "Conductor", hireDate: "2026-01-01", exitDate: "2026-02-01",
} as DocumentEmployee;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 12, 10));
});
afterEach(() => vi.useRealTimers());

describe("registry", () => {
  it("keeps the order in which the first match wins", () => {
    expect(SPECIAL_DOCUMENT_SPECS.map((s) => s.key)).toEqual(["liquidacion", "nomina", "dotacion", "descuento_vacaciones", "dias_no_laborados", "preaviso_modificacion", "preaviso_terminacion", "contrato_conductor", "certificado_laboral"]);
  });

  // The names and categories of the templates the legacy app had.
  it.each([
    ["Liquidación", "retiro", "liquidacion"],
    ["Nómina", "nomina", "nomina"],
    ["Entrega de dotación", "dotacion", "dotacion"],
    ["Permiso por descuento de vacaciones", "permiso", "descuento_vacaciones"],
    ["Permiso por descuento de dia no laborado", "contrato", "dias_no_laborados"],
    ["Contrato a término indefinido - conductores", "contrato", "contrato_conductor"],
    ["Certificado laboral", "contrato", "certificado_laboral"],
    ["Preaviso de terminación", "retiro", "preaviso_terminacion"],
    ["Preaviso modificación contrato contractual", "contrato", "preaviso_modificacion"],
  ])("recognizes the template %s (%s) as %s", (name, category, key) => {
    expect(findSpecialSpec({ name, category })?.key).toBe(key);
  });

  it.each([
    ["Contrato de trabajo general", "contrato"],
    ["Memorando de llamado de atención", "disciplinario"],
    ["Audiencia de descargos", "descargos"],
  ])("leaves the plain template %s (%s) as text", (name, category) => {
    expect(findSpecialSpec({ name, category })).toBeUndefined();
  });

  it("lets the first registered type win when several match", () => {
    expect(findSpecialSpec({ category: "otros", name: "Liquidación de nómina" })?.key).toBe("liquidacion");
  });
});

describe("signable documents", () => {
  it("can share every special document the worker signs", () => {
    expect(findSignableSpec("certificado_laboral")).toBeUndefined();
    expect(SIGNABLE_KINDS).toEqual(["liquidacion", "nomina", "dotacion", "descuento_vacaciones", "dias_no_laborados", "preaviso_modificacion", "preaviso_terminacion", "contrato_conductor"]);
  });
  it("finds a signable spec by the stored kind", () => {
    expect(findSignableSpec("dotacion")?.key).toBe("dotacion");
    expect(findSignableSpec("nomina")?.key).toBe("nomina");
    expect(findSignableSpec("contrato")).toBeUndefined();
  });
});

describe("employer data of the letters", () => {
  it.each(["descuento_vacaciones", "dias_no_laborados"])("%s defaults from the company of the employee", (kind) => {
    const spec = findSignableSpec(kind)!;
    expect(spec.defaults({ employee, company: companies[1], companies })).toMatchObject({
      empleador: "FABIAN PAEZ",
      empleadorNit: "74439231-1",
      empresaNombre: "Fabian Páez",
      direccion: "CRA. 12 Nº 10-03",
      ciudad: "Chiquinquirá",
    });
  });
});

describe("shareData", () => {
  it("keeps the calculation sent with a liquidation", () => {
    const spec = findSignableSpec("liquidacion")!;
    const input = { ...spec.defaults({ employee, company: companies[1], companies }), salario: 1_000_000 };
    const data = shareData("liquidacion", input);
    expect(Object.keys(data)).toEqual(["input", "calc"]);
    expect((data.calc as { cesantias: number }).cesantias).toBe(Math.round((1_000_000 * 32) / 360));
  });
  it("keeps the calculation sent with a payroll receipt", () => {
    const spec = findSignableSpec("nomina")!;
    const input = { ...spec.defaults({ employee, company: companies[1], companies }), salario: 1_500_000, dias: 15 };
    const data = shareData("nomina", input);
    expect(Object.keys(data)).toEqual(["input", "calc"]);
    expect(data.calc).toMatchObject({ devengado: 750_000, auxTransporte: 100_000, neto: 790_000 });
  });
  it("wraps the input of the other documents", () => {
    const spec = findSignableSpec("dotacion")!;
    const input = spec.defaults({ employee, company: companies[1], companies });
    expect(shareData("dotacion", input)).toEqual({ input });
  });
  it("refuses a document that cannot be shared", () => {
    expect(() => shareData("contrato", {})).toThrow();
  });
});

describe("specLogoPath", () => {
  const ctx = { companies, isleroLogoPath: "logos/islero.png" };
  it("takes the logo of the dependency chosen in a liquidation", () => {
    const spec = findSignableSpec("liquidacion")!;
    const input = spec.defaults({ employee, company: companies[1], companies });
    expect(specLogoPath("liquidacion", input, ctx)).toBe("logos/fab.png");
    expect(specLogoPath("liquidacion", { ...input, empresaId: "c-tra" }, ctx)).toBe("logos/tra.png");
    expect(specLogoPath("liquidacion", { ...input, empresaId: null }, ctx)).toBeNull();
  });
  it("keeps the logo of a liquidation shared with an old dependency key", () => {
    const input = { empresaId: null, dependenciaKey: "eds" };
    expect(specLogoPath("liquidacion", input, ctx)).toBe("logos/islero.png");
    expect(specLogoPath("liquidacion", { empresaId: null, dependenciaKey: "transportes" }, ctx)).toBe("logos/tra.png");
  });
  it("takes the logo of the company chosen in the form for the other documents", () => {
    const spec = findSignableSpec("dotacion")!;
    const input = spec.defaults({ employee, company: companies[1], companies });
    expect(specLogoPath("dotacion", input, ctx)).toBe("logos/fab.png");
    expect(specLogoPath("dotacion", { ...input, empresaId: null }, ctx)).toBeNull();
  });
  it("has no own logo for the payroll receipt (the company of the employee decides)", () => {
    expect(specLogoPath("nomina", {}, ctx)).toBeUndefined();
  });
});
