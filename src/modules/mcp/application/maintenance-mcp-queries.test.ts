import { describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/permissions";
import { fakeRepository, fleetVehicle, mcpUser } from "./fake-repository";
import type { FleetVehicle } from "./fleet-mcp-queries";
import { createMaintenanceMcpQueries } from "./maintenance-mcp-queries";
import { allowedTools, McpQueryError } from "./mcp-access";

const TOOLS = ["mantenimiento_vehiculo", "mantenimientos_pendientes"];
const user = mcpUser({ role: "staff" });
const now = () => new Date("2026-12-26T15:00:00Z");

const lastOil = (date: string, km: number) => ({ date, km, nextKm: null, nextDate: null, intervalKm: 10000, intervalMonths: 6 });
const withOil = (vehicle: FleetVehicle, oil: FleetVehicle["lastOil"]): FleetVehicle => ({ ...vehicle, lastOil: oil });

const vehicles = [
  // Due soon by km: 300 km left.
  withOil(fleetVehicle(1, "TRN-084", { currentKm: 119700 }), lastOil("2026-12-01", 110000)),
  fleetVehicle(2, "S-88490", { className: "Remolque" }),
  // Overdue by date, but parked: silenced.
  withOil(fleetVehicle(3, "ABC-123", { status: "IDLE" }), lastOil("2025-01-01", 1000)),
  withOil(fleetVehicle(4, "XYZ-999", { status: "SOLD" }), lastOil("2025-01-01", 1000)),
  // Overdue by date.
  withOil(fleetVehicle(5, "DEF-456", { currentKm: 2000 }), lastOil("2026-01-10", 1000)),
  // Up to date.
  withOil(fleetVehicle(6, "GHI-789", { currentKm: 1100 }), lastOil("2026-12-20", 1000)),
  withOil(fleetVehicle(7, "JKL-012", { status: "IN_WORKSHOP" }), lastOil("2025-01-01", 1000)),
];

const logRow = { plate: "TRN-084", driverName: "Pedro Ruiz", attachmentPath: "secreto.pdf" };
const oilRow = (id: number) => ({
  ...logRow,
  id,
  date: "2026-12-01",
  km: 110000,
  intervalMonths: 6,
  intervalKm: 10000,
  nextDate: null,
  nextKm: null,
  price: 900000,
  notes: "Filtro nuevo",
  items: [{ quantity: 48, detail: "CUARTOS DELO 15W40" }],
  odometerWorking: true,
  currentKm: 119700,
  oilMode: "both" as const,
});

const repository = fakeRepository({
  fleet: { vehicles },
  oil: { 1: [oilRow(1)] },
  tireChanges: { 1: [{ ...logRow, id: 1, date: "2026-11-01", quantity: 2, reference: "295/80", provider: "Llantas SA", price: 3000000, notes: null }] },
  fuel: { 1: [{ ...logRow, id: 1, date: "2026-12-25", gallons: 80, urea: null, amount: 800000, provider: "Terpel" }] },
  tireEvents: { 2: [{ id: 1, type: "CHANGE", date: "2026-10-01", position: "E1-I-EXT", reference: "11R22.5", provider: null, price: 1000000, notes: null }] },
});
const queries = createMaintenanceMcpQueries(repository, now);

describe("maintenance MCP permissions", () => {
  it("follows the fleet section, as the vehicle file does", () => {
    for (const role of ["admin", "staff", "assistant", "superadmin"] as const) {
      expect(allowedTools(mcpUser({ role })).filter((t) => TOOLS.includes(t))).toEqual(TOOLS);
    }
    for (const role of ["dispatcher", "loader", "hr"] as const) {
      expect(allowedTools(mcpUser({ role })).filter((t) => TOOLS.includes(t))).toEqual([]);
    }
  });

  it("refuses the queries without it", async () => {
    await expect(queries.vehicleMaintenance(mcpUser(), { placa: "TRN-084" })).rejects.toThrow(ForbiddenError);
    await expect(queries.pendingMaintenance(mcpUser(), {})).rejects.toThrow(ForbiddenError);
  });
});

describe("mantenimiento_vehiculo", () => {
  it("answers the next oil change and the history, without drivers or files", async () => {
    const answer = await queries.vehicleMaintenance(user, { placa: "trn084" });
    expect(answer).toMatchObject({
      placa: "TRN-084",
      km_actual: 119700,
      proximo_cambio: { estado: "por_vencer", km: 120000, fecha: "2027-06-01", km_restantes: 300, dias_restantes: 157 },
      cambios_aceite: {
        hay_mas: false,
        filas: [{ fecha: "2026-12-01", km: 110000, proximo_km: null, proximo_fecha: null, precio: 900000, notas: "Filtro nuevo", insumos: [{ cantidad: 48, detalle: "CUARTOS DELO 15W40" }] }],
      },
      cambios_llantas: { hay_mas: false, filas: [{ fecha: "2026-11-01", cantidad: 2, referencia: "295/80", proveedor: "Llantas SA", precio: 3000000, notas: null }] },
      tanqueos: { hay_mas: false, filas: [{ fecha: "2026-12-25", galones: 80, urea: null, valor: 800000, proveedor: "Terpel" }] },
      llantas_remolque: null,
    });
    const json = JSON.stringify(answer);
    expect(json).not.toContain("Pedro Ruiz");
    expect(json).not.toContain("secreto");
  });

  it("answers the tire events of a trailer and no oil or fuel", async () => {
    const answer = await queries.vehicleMaintenance(user, { placa: "S-88490" });
    expect(answer).toMatchObject({
      proximo_cambio: null,
      cambios_aceite: null,
      tanqueos: null,
      llantas_remolque: {
        hay_mas: false,
        filas: [{ fecha: "2026-10-01", tipo: "cambio", posicion: "Eje 1 · Izquierda · Exterior", referencia: "11R22.5", precio: 1000000 }],
      },
    });
  });

  it("limits each history and says there is more", async () => {
    const many = createMaintenanceMcpQueries(fakeRepository({ fleet: { vehicles }, oil: { 1: [oilRow(1), oilRow(2)] } }), now);
    const answer = await many.vehicleMaintenance(user, { placa: "TRN-084", limite: 1 });
    expect(answer.cambios_aceite?.hay_mas).toBe(true);
    expect(answer.cambios_aceite?.filas).toHaveLength(1);
  });

  it("refuses an unknown plate", async () => {
    await expect(queries.vehicleMaintenance(user, { placa: "ZZZ-000" })).rejects.toThrow(McpQueryError);
  });
});

describe("mantenimientos_pendientes", () => {
  it("lists overdue first, without parked or sold vehicles nor trailers", async () => {
    const answer = await queries.pendingMaintenance(user, {});
    expect(answer).toMatchObject({ total: 2, siguiente_pagina: null });
    expect(answer.vehiculos.map((v) => [v.placa, v.estado])).toEqual([
      ["DEF-456", "vencido"],
      ["TRN-084", "por_vencer"],
    ]);
    expect(answer.vehiculos[0]).toMatchObject({ ultimo_cambio: "2026-01-10", fecha: "2026-07-10", km: 11000, km_actual: 2000 });
  });
});
