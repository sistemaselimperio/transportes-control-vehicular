import { describe, expect, it } from "vitest";
import type { LiquidacionInput } from "../domain/liquidation";
import { generatedDocumentSchema, parseShareInput, templateSchema } from "./document-schemas";

const liquidation: LiquidacionInput = {
  ciudad: "Chiquinquirá",
  fecha: "2026-03-02",
  nombre: "Luis Pineda",
  cedula: "1053348102",
  cargo: "Conductor",
  empresaId: "7d6b28d9-5e3b-4640-ba37-8da21a421604",
  dependencia: "Transportes El Imperio SAS",
  fechaIngreso: "2026-01-01",
  fechaHasta: "2026-03-01",
  diasServicio: 60,
  salario: 1_000_000,
  auxilio: 200_000,
  diasCesantias: 60,
  diasIntereses: 60,
  diasPrima: 60,
  diasVacaciones: 60,
  divCesantias: 360,
  divIntereses: 360,
  divPrima: 360,
  divVacaciones: 720,
  tasaIntereses: 0.12,
  valorCesantias: null,
  observaciones: "",
};

describe("templateSchema", () => {
  const valid = { name: " Contrato conductores ", category: "contrato", companyId: "", body: "Hola {NOMBRE}" };

  it("trims the name and turns a blank company into null (all companies)", () => {
    expect(templateSchema.parse(valid)).toEqual({ name: "Contrato conductores", category: "contrato", companyId: null, body: "Hola {NOMBRE}" });
  });
  it("accepts a company id", () => {
    const id = "7d6b28d9-5e3b-4640-ba37-8da21a421604";
    expect(templateSchema.parse({ ...valid, companyId: id }).companyId).toBe(id);
  });
  it("requires the name and a body with something in it", () => {
    expect(() => templateSchema.parse({ ...valid, name: "  " })).toThrow("El nombre y el contenido son obligatorios.");
    expect(() => templateSchema.parse({ ...valid, body: " \n " })).toThrow("El nombre y el contenido son obligatorios.");
  });
  it("keeps the body as typed (only the emptiness is checked)", () => {
    expect(templateSchema.parse({ ...valid, body: "  A\n\nB  " }).body).toBe("  A\n\nB  ");
  });
  it("rejects an unknown category and a malformed company", () => {
    expect(() => templateSchema.parse({ ...valid, category: "inventada" })).toThrow();
    expect(() => templateSchema.parse({ ...valid, companyId: "no-es-uuid" })).toThrow();
  });
  it("still accepts the legacy categories of old templates", () => {
    for (const category of ["disciplinario", "retiro", "novedad", "vacaciones"]) {
      expect(templateSchema.parse({ ...valid, category }).category).toBe(category);
    }
  });
});

describe("generatedDocumentSchema", () => {
  const ids = { templateId: "7d6b28d9-5e3b-4640-ba37-8da21a421604", employeeId: "2e60ce88-cc72-4152-be34-73f04a46d57b" };
  it("accepts the text of a document", () => {
    expect(generatedDocumentSchema.parse({ ...ids, content: "Texto" }).content).toBe("Texto");
  });
  it("rejects an empty or huge text and bad ids", () => {
    expect(() => generatedDocumentSchema.parse({ ...ids, content: "" })).toThrow();
    expect(() => generatedDocumentSchema.parse({ ...ids, content: "x".repeat(200_001) })).toThrow();
    expect(() => generatedDocumentSchema.parse({ ...ids, templateId: "x", content: "a" })).toThrow();
  });
  it("accepts the snapshot of a special document", () => {
    const parsed = generatedDocumentSchema.parse({ ...ids, content: "T", kind: "dotacion", data: { input: { a: 1 }, logoRef: "islero" } });
    expect(parsed.kind).toBe("dotacion");
    expect(parsed.data).toEqual({ input: { a: 1 }, logoRef: "islero" });
  });
  it("accepts a text document without snapshot or with only the logo", () => {
    expect(generatedDocumentSchema.parse({ ...ids, content: "T", kind: null, data: { logoRef: null } }).kind).toBeNull();
  });
  it("rejects an unknown kind and an oversized snapshot", () => {
    expect(() => generatedDocumentSchema.parse({ ...ids, content: "T", kind: "otro" })).toThrow();
    expect(() => generatedDocumentSchema.parse({ ...ids, content: "T", kind: "dotacion", data: { input: "x".repeat(200_001), logoRef: null } })).toThrow();
  });
});

describe("parseShareInput", () => {
  it("accepts a liquidation as the form produces it", () => {
    expect(parseShareInput("liquidacion", liquidation)).toEqual(liquidation);
  });
  it("accepts a liquidation without note and with a typed cesantías value", () => {
    const { observaciones: _omit, ...withoutNote } = liquidation;
    void _omit;
    expect(parseShareInput("liquidacion", { ...withoutNote, valorCesantias: 500_000 }).valorCesantias).toBe(500_000);
  });
  it("rejects a liquidation with a wrong shape", () => {
    expect(() => parseShareInput("liquidacion", { ...liquidation, salario: "mucho" })).toThrow();
    expect(() => parseShareInput("liquidacion", { ...liquidation, empresaId: "no-es-uuid" })).toThrow();
    expect(() => parseShareInput("liquidacion", { ...liquidation, empresaId: undefined })).toThrow();
    expect(() => parseShareInput("liquidacion", { ...liquidation, salario: Number.POSITIVE_INFINITY })).toThrow();
    expect(() => parseShareInput("liquidacion", {})).toThrow();
  });
  it("accepts a liquidation without company, and an old one that still carries its dependency key", () => {
    expect(parseShareInput("liquidacion", { ...liquidation, empresaId: null }).empresaId).toBeNull();
    const old = parseShareInput("liquidacion", { ...liquidation, empresaId: null, dependenciaKey: "fabian" });
    expect(old).toMatchObject({ empresaId: null, dependenciaKey: "fabian" });
  });
  it("accepts the other signable documents and drops unknown fields", () => {
    const dotacion = { fecha: "2026-04-30", nombre: "Ana", cedula: "1", cargo: "X", proceso: "", empresaId: null, entregados: ["dotacion:overol"] };
    expect(parseShareInput("dotacion", { ...dotacion, extra: "x" })).toEqual(dotacion);
    const dv = { fecha: "2026-10-22", empresaId: null, empleador: "A", empleadorNit: "1", empresaNombre: "B", direccion: "C", ciudad: "D", nombre: "Ana", cedula: "1", cedulaLugar: "", desde: "2026-10-13", hasta: "2026-10-15", dias: "3" };
    expect(parseShareInput("descuento_vacaciones", dv)).toEqual(dv);
    const dnl = { fecha: "2026-10-22", empresaId: null, empleador: "A", empleadorNit: "1", empresaNombre: "B", direccion: "C", ciudad: "D", nombre: "Ana", cedula: "1", cedulaLugar: "", desde: "2026-10-05", hasta: "2026-10-06", quincena: "primera", quincenaMes: "10" };
    expect(parseShareInput("dias_no_laborados", dnl)).toEqual(dnl);
  });
  it("still accepts the letters shared before the employer address and city were stored", () => {
    const base = { fecha: "2026-10-22", empresaId: null, empleador: "A", empleadorNit: "1", empresaNombre: "B", nombre: "Ana", cedula: "1", cedulaLugar: "", desde: "2026-10-05", hasta: "2026-10-06" };
    const dnl = { ...base, quincena: "primera", quincenaMes: "10" };
    expect(parseShareInput("dias_no_laborados", dnl)).toEqual(dnl);
    const dv = { ...base, direccion: "C", dias: "3" };
    expect(parseShareInput("descuento_vacaciones", dv)).toEqual(dv);
  });
  it("rejects a dotación with an item that is not in the format", () => {
    expect(() => parseShareInput("dotacion", { fecha: "", nombre: "A", cedula: "1", cargo: "", proceso: "", empresaId: null, entregados: ["inventado"] })).toThrow();
  });
  it("rejects a kind that cannot be shared", () => {
    expect(() => parseShareInput("contrato", {})).toThrow();
  });
  it("accepts a contract change notice and rejects a wrong date", () => {
    const notice = { fecha: "2026-11-20", ciudad: "Tunja", empresaId: null, empresaNombre: "A", empresaNit: "1", nombre: "Ana", cedula: "1", fechaVencimiento: "2026-12-31" };
    expect(parseShareInput("preaviso_modificacion", { ...notice, extra: "x" })).toEqual(notice);
    expect(parseShareInput("preaviso_terminacion", notice)).toEqual(notice);
    expect(() => parseShareInput("preaviso_modificacion", { ...notice, fechaVencimiento: "mañana" })).toThrow();
  });
  it("accepts a payroll receipt and rejects a wrong shape", () => {
    const nomina = { nombre: "Ana", cedula: "1", expedicion: "Tunja", fechaIngreso: "2026-01-01", mes: 11, anio: 2026, salario: 1_500_000, auxilio: 200_000, dias: 30, tasaSalud: 0.04, tasaPension: 0.04, otrasDeducciones: 0 };
    expect(parseShareInput("nomina", { ...nomina, extra: "x" })).toEqual(nomina);
    expect(() => parseShareInput("nomina", { ...nomina, mes: 12 })).toThrow();
    expect(() => parseShareInput("nomina", { ...nomina, salario: "mucho" })).toThrow();
    expect(() => parseShareInput("nomina", {})).toThrow();
  });
});
