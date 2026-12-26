import { createMcpHandler } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/permissions";
import { createCashMcpQueries } from "./cash-mcp-queries";
import { createCoteroMcpQueries } from "./cotero-mcp-queries";
import { fakeRepository, fakeTurnStore, fleetDriver, fleetInspection, fleetReport, fleetVehicle, mcpUser } from "./fake-repository";
import { createFleetMcpQueries } from "./fleet-mcp-queries";
import { createHrMcpQueries } from "./hr-mcp-queries";
import { createLogbookMcpQueries } from "./logbook-mcp-queries";
import { createMaintenanceMcpQueries } from "./maintenance-mcp-queries";
import { allowedTools, McpQueryError } from "./mcp-access";
import { createMcpServer, type McpQueries } from "./mcp-server";
import { createOrdersLoadsMcpQueries } from "./orders-loads-mcp-queries";
import { createTodayMcpQueries } from "./today-mcp-queries";
import { createTurnMcpQueries } from "./turn-mcp-queries";
import { createTurnMcpWrites } from "./turn-mcp-writes";

const FLEET = ["vehiculos", "vehiculo", "vencimientos_flota"];
const INSPECTIONS = ["preoperacionales", "partes_diarios"];
const ALL = [...FLEET, ...INSPECTIONS, "conductores"];

/** What a careless mapper would leak: every fake row carries it. */
const SECRETS = {
  nationalId: "1234567890",
  driverNationalId: "1098765432",
  phone: "3009998877",
  documentNumber: "900123456-7",
  signature: "data:image/png;base64,SECRETA",
  storagePath: "vehicles/secreto.pdf",
  photoUrl: "https://secreto.test/foto.jpg",
  price: "87654321",
  buyer: "Comprador Secreto",
  engineNumber: "MOTOR-SECRETO-1",
  chassisNumber: "CHASIS-SECRETO-2",
  serialNumber: "SERIE-SECRETA-3",
  ownerName: "Propietario Secreto",
};

const dirty = <T extends object>(row: T): T => ({ ...SECRETS, ...row });

function expectNoSecrets(json: string) {
  for (const [key, value] of Object.entries(SECRETS)) {
    expect(json).not.toContain(value);
    expect(json).not.toContain(`"${key}"`);
  }
}

const tractor = fleetVehicle(1, "TRN-084", {
  capacity: 35,
  currentKm: 120000,
  driver: "Pedro Ruiz",
  trailerPlate: "S-88490",
  soat: { kind: null, expiresOn: "2026-12-20", notApplicable: false },
  tecno: { kind: null, expiresOn: "2027-02-04", notApplicable: false },
  policy: { kind: "RC", expiresOn: "2027-12-01", notApplicable: false },
  tax: { kind: "PAID_YEAR", year: 2026 },
});
const vehicles = [
  tractor,
  fleetVehicle(2, "S-88490", { className: "Remolque", towedByPlate: "TRN-084" }),
  fleetVehicle(3, "ABC-123", { status: "IDLE", className: "Turbo", soat: { kind: null, expiresOn: "2020-01-01", notApplicable: false } }),
  fleetVehicle(4, "XYZ-999", { status: "SOLD", className: "Turbo" }),
].map((v) =>
  dirty({
    ...v,
    owner: dirty({ name: SECRETS.ownerName, group: "IMPERIO" as const }),
    driver: v.driver && dirty({ ...v.driver, phone: SECRETS.phone }),
    technical: { ...v.technical, engineNumber: SECRETS.engineNumber, chassisNumber: SECRETS.chassisNumber, serialNumber: SECRETS.serialNumber },
  }),
);

const repository = fakeRepository({
  fleet: {
    vehicles,
    drivers: [
      dirty(fleetDriver("Pedro Ruiz", { plates: ["TRN-084"] })),
      dirty(fleetDriver("Álvaro Díaz", { status: "INACTIVE" })),
    ],
    inspections: [
      dirty(
        fleetInspection(1, {
          inspectionDate: "2026-12-26",
          hasCriticalFailure: true,
          answers: {
            "brakes.pedal": { status: "MAL", note: "Pedal largo" },
            "driver.rested": { status: "MAL", note: "Diagnóstico reservado" },
            "documents.soat": { status: "BIEN" },
          },
          exitDecision: "NO_APTO",
          closureDate: "2026-12-26",
          closureWorkOrder: "OT-1",
          closureAction: "Se ajustó el freno",
          closureResponsible: "Jefe de taller",
        }),
      ),
      dirty(fleetInspection(1, { inspectionDate: "2026-12-25", driverName: "Luis Gómez" })),
      dirty(fleetInspection(3, { inspectionDate: "2026-12-26", plate: "ABC-123" })),
    ],
    reports: [
      dirty(fleetReport(1, { date: "2026-12-26", pendingMaintenance: "Cambiar llanta" })),
      dirty(fleetReport(3, { date: "2026-12-26", plate: "ABC-123", vehiclePlate: "ABC-123", trailerPlate: null, driverName: "Luis Gómez" })),
      dirty(fleetReport(1, { date: "2026-12-20" })),
    ],
  },
});

const now = () => new Date("2026-12-26T15:00:00Z");
const fleet = createFleetMcpQueries(repository, now);
const boss = mcpUser({ role: "admin" });

const reads = (user: ReturnType<typeof mcpUser>) => [
  () => fleet.vehicles(user, {}),
  () => fleet.vehicle(user, { placa: "trn084" }),
  () => fleet.expirations(user, { dias: 365 }),
  () => fleet.inspections(user, {}),
  () => fleet.dailyReports(user, {}),
  () => fleet.drivers(user, {}),
];

/** The same calls, through the protocol. */
const CALLS: Array<[string, Record<string, unknown>]> = [
  ["vehiculos", {}],
  ["vehiculo", { placa: "TRN-084" }],
  ["vencimientos_flota", { dias: 365 }],
  ["preoperacionales", { placa: "TRN-084" }],
  ["partes_diarios", { placa: "TRN-084" }],
  ["conductores", {}],
];

const queries: McpQueries = {
  turns: createTurnMcpQueries(repository, now),
  turnWrites: createTurnMcpWrites({ ...fakeTurnStore(), invalidate: () => {}, clock: now }),
  cash: createCashMcpQueries(repository),
  logbook: createLogbookMcpQueries(repository),
  commercial: createOrdersLoadsMcpQueries(repository),
  hr: createHrMcpQueries(repository, now),
  fleet,
  today: createTodayMcpQueries(
    { turns: createTurnMcpQueries(repository, now), commercial: createOrdersLoadsMcpQueries(repository), fleet, cash: createCashMcpQueries(repository) },
    now,
  ),
  coteros: createCoteroMcpQueries(repository),
  maintenance: createMaintenanceMcpQueries(repository, now),
};

async function call(name: string, args: Record<string, unknown>) {
  const handler = createMcpHandler(() => createMcpServer(boss, queries));
  const response = await handler.fetch(
    new Request("http://localhost/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    }),
  );
  const body = await response.text();
  const data = body.split("\n").find((line) => line.startsWith("data:"));
  return JSON.parse(data ? data.slice(5) : body).result;
}

describe("fleet MCP queries", () => {
  it("are gated by the fleet, inspections and drivers sections", async () => {
    for (const role of ["admin", "staff", "assistant", "superadmin"] as const) {
      expect(allowedTools(mcpUser({ role })).filter((n) => ALL.includes(n))).toEqual(ALL);
    }
    for (const role of ["dispatcher", "loader", "hr"] as const) {
      const user = mcpUser({ role });
      expect(allowedTools(user).filter((n) => ALL.includes(n))).toEqual([]);
      for (const read of reads(user)) await expect(read()).rejects.toThrow(ForbiddenError);
    }
  });

  it("never answers a sensitive key or value", async () => {
    expectNoSecrets(JSON.stringify(await Promise.all(reads(boss).map((read) => read()))));
    for (const [name, args] of CALLS) {
      const result = await call(name, args);
      expect(result.isError).toBeFalsy();
      expectNoSecrets(result.content[0].text);
    }
  });

  it("lists vehicles with their towing link and document statuses", async () => {
    const answer = await fleet.vehicles(boss, { buscar: "trn" });
    expect(answer).toEqual({
      pagina: 1,
      total: 1,
      siguiente_pagina: null,
      vehiculos: [
        {
          placa: "TRN-084",
          clase: "Tractocamión",
          estado: "activo",
          capacidad_toneladas: 35,
          remolque: "S-88490",
          remolcado_por: null,
          documentos: {
            soat: { vence: "2026-12-20", estado: "vencido" },
            tecnomecanica: { vence: "2027-02-04", estado: "vigente" },
            poliza: { vence: "2027-12-01", estado: "vigente", tipo: "RC" },
          },
        },
      ],
    });
  });

  it("filters vehicles by status and class", async () => {
    expect((await fleet.vehicles(boss, { estado: "quieta" })).vehiculos.map((v) => v.placa)).toEqual(["ABC-123"]);
    expect((await fleet.vehicles(boss, { clase: "remolque" })).vehiculos.map((v) => v.placa)).toEqual(["S-88490"]);
  });

  it("answers one vehicle, by any spelling of its plate", async () => {
    expect(await fleet.vehicle(boss, { placa: "trn 084" })).toMatchObject({
      placa: "TRN-084",
      km: 120000,
      conductor: "Pedro Ruiz",
      remolque: "S-88490",
      alertas_silenciadas: false,
      impuesto: { valor: "2026", estado: "vigente" },
    });
    await expect(fleet.vehicle(boss, { placa: "NOP-000" })).rejects.toThrow(McpQueryError);
  });

  it("lists expirations without silenced vehicles, within the days asked", async () => {
    const soon = await fleet.expirations(boss, {});
    expect(soon.dias).toBe(30);
    const kinds = async (dias?: number) =>
      (await fleet.expirations(boss, { dias })).alertas.filter((a) => a.placa === "TRN-084" && a.tipo !== "aceite").map((a) => a.tipo);
    expect(await kinds()).toEqual(["soat"]);
    expect(await kinds(60)).toEqual(["soat", "tecnomecanica"]);
    expect(soon.alertas.map((a) => a.placa)).not.toContain("ABC-123");
    expect(soon.alertas.map((a) => a.placa)).not.toContain("XYZ-999");
  });

  it("answers inspections with their findings, exit decision and closure", async () => {
    const { preoperacionales, hay_mas } = await fleet.inspections(boss, { fecha: "2026-12-26", placa: "TRN-084" });
    expect(hay_mas).toBe(false);
    expect(preoperacionales).toEqual([
      {
        fecha: "2026-12-26",
        hora: "06:00",
        placa: "TRN-084",
        remolque: null,
        conductor: "Pedro Ruiz",
        falla_critica: true,
        fallas: [
          { seccion: "Conductor", item: "Punto del conductor (ver en la app)", critico: true, observacion: null },
          { seccion: "Frenos", item: "Freno de pedal", critico: true, observacion: "Pedal largo" },
        ],
        salida: "no_apto",
        hora_autorizada: null,
        cierre: { fecha: "2026-12-26", orden_trabajo: "OT-1", accion: "Se ajustó el freno", responsable: "Jefe de taller" },
      },
    ]);
  });

  it("limits and searches inspections", async () => {
    expect((await fleet.inspections(boss, { limite: 1 })).hay_mas).toBe(true);
    expect((await fleet.inspections(boss, { buscar: "luis" })).preoperacionales.map((p) => p.conductor)).toEqual(["Luis Gómez"]);
    await expect(fleet.inspections(boss, { fecha: "2026-02-31" })).rejects.toThrow(McpQueryError);
    await expect(fleet.inspections(boss, { placa: "NOP-000" })).rejects.toThrow(McpQueryError);
  });

  it("answers today's daily reports, searchable", async () => {
    const today = await fleet.dailyReports(boss, {});
    expect(today).toMatchObject({ fecha: "2026-12-26", total: 2 });
    expect((await fleet.dailyReports(boss, { buscar: "llanta" })).partes.map((p) => p.placa)).toEqual(["TRN-084"]);
  });

  it("answers the daily reports of a plate, or of a plate on a date", async () => {
    expect((await fleet.dailyReports(boss, { placa: "trn084" })).partes.map((p) => p.fecha)).toEqual(["2026-12-26", "2026-12-20"]);
    expect((await fleet.dailyReports(boss, { placa: "TRN-084", fecha: "2026-12-20" })).partes).toHaveLength(1);
  });

  it("lists drivers with their status and plates, never searching identity data", async () => {
    expect(await fleet.drivers(boss, {})).toEqual({
      total: 2,
      conductores: [
        { nombre: "Álvaro Díaz", estado: "inactivo", activo: false, placas: [] },
        { nombre: "Pedro Ruiz", estado: "activo", activo: true, placas: ["TRN-084"] },
      ],
    });
    expect((await fleet.drivers(boss, { buscar: "alvaro" })).total).toBe(1);
    expect((await fleet.drivers(boss, { buscar: SECRETS.nationalId })).total).toBe(0);
  });
});
