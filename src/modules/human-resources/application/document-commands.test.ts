import { describe, expect, it } from "vitest";
import { findSpecialSpec } from "../domain/document-kinds";
import { HumanResourcesError } from "../domain/employee";
import type { DocumentCompany } from "../domain/document-types";
import type { DotacionInput } from "../domain/equipment-delivery";
import type { LiquidacionInput } from "../domain/liquidation";
import type { NominaInput } from "../domain/payroll-slip";
import { createDocumentCommands, type DocumentPorts, type EmployeeSummary, type GeneratedDocumentRecord, type GeneratedDocumentValues, type SharedDocumentRow, type TemplateRecord } from "./document-commands";

const COMPANIES: DocumentCompany[] = [
  { id: "7d6b28d9-5e3b-4640-ba37-8da21a421604", name: "Transportes El Imperio SAS", nit: null, logoPath: "logos/tra.png", legalRepresentative: null, address: null, city: null },
  { id: "2e60ce88-cc72-4152-be34-73f04a46d57b", name: "Fabian Páez", nit: null, logoPath: null, legalRepresentative: null, address: null, city: null },
];

interface World {
  templates: Map<string, TemplateRecord>;
  employees: Map<string, EmployeeSummary>;
  generated: GeneratedDocumentValues[];
  /** The rows of the history by id, for the edit. */
  history: Map<string, GeneratedDocumentRecord>;
  shared: Map<string, SharedDocumentRow>;
  isleroLogoPath: string | null;
  /** When the links were created. */
  now: Date;
  /** The clock the commands read. */
  clock: Date;
}

function setup() {
  const world: World = {
    templates: new Map([
      ["t-plain", { id: "t-plain", name: "Contrato de trabajo", category: "contrato" }],
      ["t-liq", { id: "t-liq", name: "Liquidación", category: "retiro" }],
    ]),
    employees: new Map([["e1", { id: "e1", fullName: "LUIS PINEDA", companyId: COMPANIES[0]!.id, companyName: "Transportes El Imperio SAS", position: "Conductor", workLocation: null }]]),
    generated: [],
    history: new Map(),
    shared: new Map(),
    isleroLogoPath: "logos/islero.png",
    now: new Date("2026-01-01T10:00:00Z"),
    clock: new Date("2026-01-01T10:00:00Z"),
  };
  let counter = 0;
  const ports: DocumentPorts = {
    findTemplate: async (id) => world.templates.get(id) ?? null,
    insertTemplate: async (v) => {
      const id = `t-${++counter}`;
      world.templates.set(id, { id, name: v.name, category: v.category });
      return { id };
    },
    updateTemplate: async (id, v) => {
      if (!world.templates.has(id)) return false;
      world.templates.set(id, { id, name: v.name, category: v.category });
      return true;
    },
    deleteTemplate: async (id) => world.templates.delete(id),
    findEmployeeSummary: async (id) => world.employees.get(id) ?? null,
    insertGeneratedDocument: async (v) => {
      world.generated.push(v);
      return { id: `g-${world.generated.length}` };
    },
    deleteGeneratedDocument: async (id) => id.startsWith("g-"),
    findGeneratedDocument: async (id) => world.history.get(id) ?? null,
    updateGeneratedDocument: async (id, v) => {
      const row = world.history.get(id);
      if (!row) return false;
      world.history.set(id, { ...row, content: v.content, data: v.data, updatedAt: v.updatedAt, updatedBy: v.updatedBy });
      return true;
    },
    loadLogoSources: async () => ({ companies: COMPANIES, isleroLogoPath: world.isleroLogoPath }),
    insertShared: async (v) => {
      const id = `s-${++counter}`;
      world.shared.set(id, { id, kind: v.kind, signedAt: null, employeeName: v.employeeName, data: v.data, logoPath: v.logoPath, createdBy: v.createdBy, createdAt: world.now, linkRenewedAt: null });
      return { id, token: `token-${id}` };
    },
    findShared: async (id) => world.shared.get(id) ?? null,
    updateUnsignedShared: async (id, v) => {
      const row = world.shared.get(id);
      if (!row || row.signedAt) return false;
      world.shared.set(id, { ...row, employeeName: v.employeeName, data: v.data, logoPath: v.logoPath });
      return true;
    },
    renewShared: async (id, at) => {
      const row = world.shared.get(id);
      if (!row || row.signedAt) return false;
      world.shared.set(id, { ...row, linkRenewedAt: at });
      return true;
    },
    deleteShared: async (id) => world.shared.delete(id),
  };
  return { world, commands: createDocumentCommands({ ports, now: () => world.clock }) };
}

const liquidation = (patch: Partial<LiquidacionInput> = {}): LiquidacionInput => ({
  ciudad: "Chiquinquirá", fecha: "2026-03-02", nombre: "Luis Pineda", cedula: "1053348102", cargo: "Conductor",
  empresaId: "7d6b28d9-5e3b-4640-ba37-8da21a421604", dependencia: "Transportes El Imperio SAS", fechaIngreso: "2026-01-01", fechaHasta: "2026-03-01",
  diasServicio: 60, salario: 1_000_000, auxilio: 200_000, diasCesantias: 60, diasIntereses: 60, diasPrima: 60, diasVacaciones: 60,
  divCesantias: 360, divIntereses: 360, divPrima: 360, divVacaciones: 720, tasaIntereses: 0.12, valorCesantias: null, observaciones: "", ...patch,
});

const PAYROLL: NominaInput = { nombre: "Luis Pineda", cedula: "1", expedicion: "Tunja", fechaIngreso: "2026-01-01", mes: 11, anio: 2026, salario: 1_500_000, auxilio: 200_000, dias: 30, tasaSalud: 0.04, tasaPension: 0.04, otrasDeducciones: 0 };

const TEMPLATE = { name: "Nuevo", category: "contrato", companyId: null, body: "Texto" };

describe("templates", () => {
  it("creates a template", async () => {
    const { commands, world } = setup();
    const { id } = await commands.createTemplate(TEMPLATE);
    expect(world.templates.get(id)?.name).toBe("Nuevo");
  });
  it("updates a plain template", async () => {
    const { commands, world } = setup();
    await commands.updateTemplate("t-plain", { ...TEMPLATE, name: "Renombrado" });
    expect(world.templates.get("t-plain")?.name).toBe("Renombrado");
  });
  it("refuses to edit a special template, which does not use its text", async () => {
    const { commands } = setup();
    await expect(commands.updateTemplate("t-liq", TEMPLATE)).rejects.toThrow("Los documentos especiales no se editan.");
  });
  it("tells when the template is gone", async () => {
    const { commands } = setup();
    await expect(commands.updateTemplate("nope", TEMPLATE)).rejects.toThrow(new HumanResourcesError("El documento base ya no existe."));
    await expect(commands.deleteTemplate("nope")).rejects.toThrow("El documento base ya no existe.");
  });
  it("deletes a template, special ones included", async () => {
    const { commands, world } = setup();
    await commands.deleteTemplate("t-liq");
    expect(world.templates.has("t-liq")).toBe(false);
  });
});

describe("saveGeneratedDocument", () => {
  it("copies the names of the template, the employee and its company", async () => {
    const { commands, world } = setup();
    await commands.saveGeneratedDocument({ templateId: "t-plain", employeeId: "e1", content: "Texto final" });
    expect(world.generated).toEqual([
      { templateId: "t-plain", templateName: "Contrato de trabajo", employeeId: "e1", employeeName: "LUIS PINEDA", companyName: "Transportes El Imperio SAS", content: "Texto final", kind: null, data: null },
    ]);
  });
  it("keeps the snapshot that rebuilds the PDF", async () => {
    const { commands, world } = setup();
    await commands.saveGeneratedDocument({ templateId: "t-liq", employeeId: "e1", content: "Texto", kind: "liquidacion", data: { input: { nombre: "A" }, logoRef: "islero" } });
    expect(world.generated[0]).toMatchObject({ kind: "liquidacion", data: { input: { nombre: "A" }, logoRef: "islero" } });
  });
  it("refuses a template or an employee that does not exist", async () => {
    const { commands } = setup();
    await expect(commands.saveGeneratedDocument({ templateId: "nope", employeeId: "e1", content: "x" })).rejects.toThrow("El documento base ya no existe.");
    await expect(commands.saveGeneratedDocument({ templateId: "t-plain", employeeId: "nope", content: "x" })).rejects.toThrow("El empleado ya no existe.");
  });
  it("deletes a history record and tells when it is gone", async () => {
    const { commands } = setup();
    await commands.deleteGeneratedDocument("g-1");
    await expect(commands.deleteGeneratedDocument("zzz")).rejects.toThrow("El registro ya no existe.");
  });
});

describe("updateGeneratedLiquidation", () => {
  const at = new Date("2026-01-05T09:00:00Z");
  const seed = (world: World, patch: Partial<GeneratedDocumentRecord> = {}) =>
    world.history.set("g-1", { id: "g-1", kind: "liquidacion", content: "viejo", data: { input: liquidation(), logoRef: "islero" }, updatedAt: null, updatedBy: null, ...patch });

  it("overwrites the row: input, regenerated text, same logo reference, who and when", async () => {
    const { commands, world } = setup();
    world.clock = at;
    seed(world);
    await commands.updateGeneratedLiquidation("user-9", "g-1", liquidation({ salario: 2_000_000 }));
    const row = world.history.get("g-1")!;
    expect((row.data!.input as LiquidacionInput).salario).toBe(2_000_000);
    expect(row.data!.logoRef).toBe("islero");
    expect(row.content).toBe(findSpecialSpec({ name: "Liquidación", category: "retiro" })!.toText(liquidation({ salario: 2_000_000 })));
    expect(row.content).not.toBe("viejo");
    expect(row.updatedAt).toEqual(at);
    expect(row.updatedBy).toBe("user-9");
  });

  it("refuses a row that is gone, is not a liquidation or has no input", async () => {
    const { commands, world } = setup();
    await expect(commands.updateGeneratedLiquidation("u", "nope", liquidation())).rejects.toThrow("El registro ya no existe.");
    seed(world, { kind: "dotacion" });
    await expect(commands.updateGeneratedLiquidation("u", "g-1", liquidation())).rejects.toThrow("Solo se pueden editar las liquidaciones.");
    seed(world, { data: null });
    await expect(commands.updateGeneratedLiquidation("u", "g-1", liquidation())).rejects.toThrow("Solo se pueden editar las liquidaciones.");
  });

  it("refuses an invalid input and leaves the row untouched", async () => {
    const { commands, world } = setup();
    seed(world);
    await expect(commands.updateGeneratedLiquidation("u", "g-1", liquidation({ fechaHasta: "2025-01-01" }))).rejects.toThrow("Revisa las fechas de ingreso y retiro.");
    expect(world.history.get("g-1")?.content).toBe("viejo");
    expect(world.history.get("g-1")?.updatedAt).toBeNull();
  });

  it("tells when the row vanished between the read and the write", async () => {
    const { world } = setup();
    seed(world);
    const racing = createDocumentCommands({
      ports: { findGeneratedDocument: async () => world.history.get("g-1")!, loadLogoSources: async () => ({ companies: COMPANIES, isleroLogoPath: null }), updateGeneratedDocument: async () => false } as unknown as DocumentPorts,
    });
    await expect(racing.updateGeneratedLiquidation("u", "g-1", liquidation())).rejects.toThrow("El registro ya no existe.");
  });
});

describe("shareDocument", () => {
  it("stores the packed liquidation with its calculation, the logo of the dependency and the author", async () => {
    const { commands, world } = setup();
    const { id, token } = await commands.shareDocument("user-1", { employeeId: "e1", kind: "liquidacion", input: liquidation() });
    expect(token).toBe(`token-${id}`);
    const row = world.shared.get(id)!;
    expect(row.kind).toBe("liquidacion");
    expect(row.employeeName).toBe("LUIS PINEDA");
    expect(row.logoPath).toBe("logos/tra.png");
    expect(row.createdBy).toBe("user-1");
    expect(Object.keys(row.data)).toEqual(["input", "calc"]);
    expect(Object.keys(row.data)).not.toContain("__kind");
  });
  it("uses the logo of the company chosen for the liquidation, none without company", async () => {
    const { commands, world } = setup();
    const withCompany = await commands.shareDocument("u", { employeeId: "e1", kind: "liquidacion", input: liquidation({ empresaId: "2e60ce88-cc72-4152-be34-73f04a46d57b" }) });
    expect(world.shared.get(withCompany.id)?.logoPath).toBeNull();
    const without = await commands.shareDocument("u", { employeeId: "e1", kind: "liquidacion", input: liquidation({ empresaId: null }) });
    expect(world.shared.get(without.id)?.logoPath).toBeNull();
  });
  it("keeps the islero logo of a liquidation that still carries the old service station key", async () => {
    const { commands, world } = setup();
    const { id } = await commands.shareDocument("u", { employeeId: "e1", kind: "liquidacion", input: liquidation({ empresaId: null, dependenciaKey: "eds" }) });
    expect(world.shared.get(id)?.logoPath).toBe("logos/islero.png");
  });
  it("stores a dotación with the logo of the chosen company", async () => {
    const { commands, world } = setup();
    const input: DotacionInput = { fecha: "2026-04-30", nombre: "A", cedula: "1", cargo: "X", proceso: "", empresaId: "7d6b28d9-5e3b-4640-ba37-8da21a421604", entregados: ["dotacion:overol"] };
    const { id } = await commands.shareDocument("u", { employeeId: "e1", kind: "dotacion", input });
    expect(world.shared.get(id)).toMatchObject({ kind: "dotacion", logoPath: "logos/tra.png", data: { input } });
  });
  it("stores a payroll receipt with the logo of the employee's company", async () => {
    const { commands, world } = setup();
    const { id } = await commands.shareDocument("u", { employeeId: "e1", kind: "nomina", input: PAYROLL });
    expect(world.shared.get(id)).toMatchObject({ kind: "nomina", logoPath: "logos/tra.png", data: { input: PAYROLL, calc: { neto: 1_580_000 }, logoRef: COMPANIES[0]!.id } });
  });
  it("uses the islero logo for the payroll receipt of an islero, or the company's when there is none", async () => {
    const { commands, world } = setup();
    world.employees.set("e1", { ...world.employees.get("e1")!, position: "Islero" });
    const own = await commands.shareDocument("u", { employeeId: "e1", kind: "nomina", input: PAYROLL });
    expect(world.shared.get(own.id)).toMatchObject({ logoPath: "logos/islero.png", data: { logoRef: "islero" } });
    world.isleroLogoPath = null;
    const fallback = await commands.shareDocument("u", { employeeId: "e1", kind: "nomina", input: PAYROLL });
    expect(world.shared.get(fallback.id)).toMatchObject({ logoPath: "logos/tra.png", data: { logoRef: COMPANIES[0]!.id } });
  });
  it("refuses an invalid document with the message of its form", async () => {
    const { commands } = setup();
    await expect(commands.shareDocument("u", { employeeId: "e1", kind: "liquidacion", input: liquidation({ salario: 0 }) })).rejects.toThrow("Ingresa el salario básico mensual.");
    await expect(
      commands.shareDocument("u", { employeeId: "e1", kind: "dotacion", input: { fecha: "", nombre: "A", cedula: "1", cargo: "", proceso: "", empresaId: null, entregados: [] } }),
    ).rejects.toThrow("Marca al menos un elemento entregado.");
  });
  it("refuses an employee that does not exist", async () => {
    const { commands } = setup();
    await expect(commands.shareDocument("u", { employeeId: "nope", kind: "liquidacion", input: liquidation() })).rejects.toThrow("El empleado ya no existe.");
  });
});

describe("updateSharedLiquidation", () => {
  it("rewrites an unsigned liquidation: name, data and logo", async () => {
    const { commands, world } = setup();
    const { id } = await commands.shareDocument("u", { employeeId: "e1", kind: "liquidacion", input: liquidation() });
    await commands.updateSharedLiquidation(id, liquidation({ nombre: " Luis F. Pineda ", salario: 2_000_000, empresaId: null, dependenciaKey: "fabian" }));
    const row = world.shared.get(id)!;
    expect(row.employeeName).toBe("Luis F. Pineda");
    expect((row.data.input as LiquidacionInput).salario).toBe(2_000_000);
    expect(row.logoPath).toBeNull();
    expect(row.kind).toBe("liquidacion");
  });
  it("keeps the name when the new one is blank", async () => {
    const { commands, world } = setup();
    const { id } = await commands.shareDocument("u", { employeeId: "e1", kind: "liquidacion", input: liquidation() });
    await commands.updateSharedLiquidation(id, liquidation({ nombre: "  " }));
    expect(world.shared.get(id)?.employeeName).toBe("LUIS PINEDA");
  });
  it("refuses a signed liquidation", async () => {
    const { commands, world } = setup();
    const { id } = await commands.shareDocument("u", { employeeId: "e1", kind: "liquidacion", input: liquidation() });
    world.shared.set(id, { ...world.shared.get(id)!, signedAt: new Date() });
    await expect(commands.updateSharedLiquidation(id, liquidation())).rejects.toThrow("El trabajador ya firmó esta liquidación; no se puede editar.");
  });
  it("refuses a link that is not a liquidation, one that is gone and an invalid input", async () => {
    const { commands, world } = setup();
    const dot = await commands.shareDocument("u", { employeeId: "e1", kind: "dotacion", input: { fecha: "", nombre: "A", cedula: "1", cargo: "", proceso: "", empresaId: null, entregados: ["dotacion:overol"] } });
    await expect(commands.updateSharedLiquidation(dot.id, liquidation())).rejects.toThrow("Solo se pueden editar las liquidaciones.");
    await expect(commands.updateSharedLiquidation("nope", liquidation())).rejects.toThrow("El documento compartido ya no existe.");
    const { id } = await commands.shareDocument("u", { employeeId: "e1", kind: "liquidacion", input: liquidation() });
    await expect(commands.updateSharedLiquidation(id, liquidation({ fechaHasta: "2025-01-01" }))).rejects.toThrow("Revisa las fechas de ingreso y retiro.");
    expect(world.shared.get(id)?.employeeName).toBe("LUIS PINEDA");
  });
});

describe("deleteSharedDocument", () => {
  it("deletes a link, even a signed one, and tells when it is gone", async () => {
    const { commands, world } = setup();
    const { id } = await commands.shareDocument("u", { employeeId: "e1", kind: "liquidacion", input: liquidation() });
    await commands.deleteSharedDocument(id);
    expect(world.shared.has(id)).toBe(false);
    await expect(commands.deleteSharedDocument(id)).rejects.toThrow("El documento compartido ya no existe.");
  });
});

describe("renewSharedDocument", () => {
  const input = { fecha: "", nombre: "A", cedula: "1", cargo: "", proceso: "", empresaId: null, entregados: ["dotacion:overol"] };

  it("renews an expired unsigned link for another hour, keeping its token", async () => {
    const { commands, world } = setup();
    const { id, token } = await commands.shareDocument("u", { employeeId: "e1", kind: "dotacion", input });
    world.clock = new Date("2026-01-01T12:00:00Z");
    await commands.renewSharedDocument(id);
    expect(world.shared.get(id)?.linkRenewedAt).toEqual(new Date("2026-01-01T12:00:00Z"));
    expect(token).toBe(`token-${id}`);
  });

  it("refuses a link that still works", async () => {
    const { commands } = setup();
    const { id } = await commands.shareDocument("u", { employeeId: "e1", kind: "dotacion", input });
    await expect(commands.renewSharedDocument(id)).rejects.toThrow("El link todavía está vigente.");
  });

  it("refuses a link renewed less than an hour ago", async () => {
    const { commands, world } = setup();
    const { id } = await commands.shareDocument("u", { employeeId: "e1", kind: "dotacion", input });
    world.clock = new Date("2026-01-01T12:00:00Z");
    await commands.renewSharedDocument(id);
    world.clock = new Date("2026-01-01T12:30:00Z");
    await expect(commands.renewSharedDocument(id)).rejects.toThrow("El link todavía está vigente.");
  });

  it("refuses a signed link and one that is gone", async () => {
    const { commands, world } = setup();
    const { id } = await commands.shareDocument("u", { employeeId: "e1", kind: "dotacion", input });
    world.clock = new Date("2026-01-01T12:00:00Z");
    world.shared.set(id, { ...world.shared.get(id)!, signedAt: new Date("2026-01-01T10:10:00Z") });
    await expect(commands.renewSharedDocument(id)).rejects.toThrow("El documento ya está firmado; no necesita renovarse.");
    await expect(commands.renewSharedDocument("nope")).rejects.toThrow("El documento compartido ya no existe.");
  });

  it("tells when the signature landed between the read and the write", async () => {
    const { commands, world } = setup();
    const { id } = await commands.shareDocument("u", { employeeId: "e1", kind: "dotacion", input });
    world.clock = new Date("2026-01-01T12:00:00Z");
    const row = world.shared.get(id)!;
    // The read sees it unsigned, the write finds it signed.
    const racing = createDocumentCommands({
      ports: { findShared: async () => row, renewShared: async () => false } as unknown as DocumentPorts,
      now: () => world.clock,
    });
    await expect(racing.renewSharedDocument(id)).rejects.toThrow("El documento ya está firmado; no necesita renovarse.");
  });
});
