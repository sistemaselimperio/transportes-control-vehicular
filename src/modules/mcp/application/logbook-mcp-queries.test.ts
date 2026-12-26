import { describe, expect, it } from "vitest";
import { fakeRepository, mcpUser, serviceRow } from "./fake-repository";
import { createLogbookMcpQueries } from "./logbook-mcp-queries";
import { allowedTools } from "./mcp-access";

const repository = () =>
  fakeRepository({
    plates: ["TRN-084", "AAA111"],
    services: {
      1: [
        serviceRow(1, { date: "2026-12-20", kind: "PREVENTIVE", description: "Cambio de filtros", price: 100 }),
        serviceRow(2, {
          date: "2026-12-10",
          kind: "CORRECTIVE",
          description: "Frenos",
          price: null,
          pettyCash: { expenseId: 3, ledgerNumber: 4, hasAttachment: true },
        }),
      ],
      2: [serviceRow(3, { date: "2026-12-15", kind: "CORRECTIVE", price: 500 })],
    },
  });

const queries = () => createLogbookMcpQueries(repository());
const admin = () => mcpUser({ role: "admin" });

/** The commercial roles (and the superadmin) also have other tools, which are tested apart. */
const logbookTools = (flags: Parameters<typeof mcpUser>[0]) => allowedTools(mcpUser(flags)).filter((name) => name.includes("bitacora"));

describe("logbook tools permissions", () => {
  it("follows the logbook section of the role matrix", () => {
    for (const role of ["admin", "assistant", "superadmin"] as const) {
      expect(logbookTools({ role })).toEqual(["bitacora_vehiculo", "resumen_bitacora"]);
    }
    for (const role of ["staff", "dispatcher", "loader"] as const) expect(logbookTools({ role })).toEqual([]);
  });

  it("refuses the reads to every other role", async () => {
    await expect(queries().vehicleServices(mcpUser(), { placa: "AAA111" })).rejects.toThrow("permiso");
    await expect(queries().logbookSummary(mcpUser({ role: "dispatcher" }), {})).rejects.toThrow("permiso");
  });
});

describe("vehicleServices", () => {
  it("finds the plate ignoring case and dashes, without petty-cash data", async () => {
    const result = await queries().vehicleServices(admin(), { placa: "trn084", limite: 1 });
    expect(result).toEqual({
      placa: "TRN-084",
      hay_mas: true,
      servicios: [{ fecha: "2026-12-20", tipo: "PREVENTIVE", descripcion: "Cambio de filtros", proveedor: null, km: null, precio: 100, notas: null }],
    });
  });

  it("searches the services", async () => {
    const result = await queries().vehicleServices(admin(), { placa: "TRN084", buscar: "fren" });
    expect(result.servicios.map((s) => s.descripcion)).toEqual(["Frenos"]);
    expect(result.hay_mas).toBe(false);
  });

  it("refuses an unknown plate", async () => {
    await expect(queries().vehicleServices(admin(), { placa: "ZZZ999" })).rejects.toThrow("No existe");
  });
});

describe("logbookSummary", () => {
  it("totals the services by kind", async () => {
    expect(await queries().logbookSummary(admin(), {})).toEqual({
      desde: null,
      hasta: null,
      placa: null,
      preventivo: { registros: 1, total: 100, sin_precio: 0 },
      correctivo: { registros: 2, total: 500, sin_precio: 1 },
      total: { registros: 3, total: 600, sin_precio: 1 },
    });
  });

  it("narrows by dates and plate", async () => {
    const result = await queries().logbookSummary(admin(), { desde: "2026-12-11", hasta: "2026-12-31", placa: "TRN084" });
    expect(result).toMatchObject({ placa: "TRN-084", total: { registros: 1, total: 100 } });
  });

  it("refuses bad dates and reversed ranges", async () => {
    await expect(queries().logbookSummary(admin(), { desde: "2026-02-31" })).rejects.toThrow("Fecha inválida");
    await expect(queries().logbookSummary(admin(), { desde: "2026-12-02", hasta: "2026-12-01" })).rejects.toThrow("anterior");
  });
});
