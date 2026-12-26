import { describe, expect, it } from "vitest";
import { day, fakeRepository, mcpUser, stop, turn } from "./fake-repository";
import { allowedTools, type McpUser } from "./mcp-access";
import { createTurnMcpQueries } from "./turn-mcp-queries";

// 2026-12-23 20:00 in Bogotá is already the 24th in UTC.
const now = () => new Date("2026-12-24T01:00:00Z");

const repository = () =>
  fakeRepository({
    days: [day(1, "2026-12-23"), day(2, "2026-12-24")],
    turns: {
      1: [
        turn(10, {
          status: "en_camino",
          vehicleId: 7,
          plate: "TRN084",
          origin: "anticipada",
          neededAt: new Date("2026-12-23T13:30:00Z"),
          departedAt: new Date("2026-12-23T14:00:00Z"),
          stops: [stop({ remissionNumber: "CEM-320", weightTons: 12 }), stop({ id: 2, position: 2, status: "cancelada", destination: "Anulada" })],
          weightTons: 12,
        }),
        turn(11, { destination: "Carrera 9\nChiquinquirá - Boyacá", stops: [stop({ destination: "Carrera 9\nChiquinquirá - Boyacá" })] }),
      ],
      2: [turn(20)],
    },
    vehicles: [
      { id: 7, plate: "TRN084", capacity: 30, status: "ACTIVE" },
      { id: 8, plate: "AAA111", capacity: 15, status: "ACTIVE" },
      { id: 9, plate: "BBB222", capacity: 5, status: "ACTIVE" },
    ],
    arrivals: [
      { id: 1, name: "Agro El Rosal", nit: "900", lastArrivalDate: "2026-12-01" },
      { id: 2, name: "Reciente", nit: null, lastArrivalDate: "2026-12-22" },
    ],
  });

const queries = () => createTurnMcpQueries(repository(), now);

/** The commercial roles also have the order, load and client tools, which are tested apart. */
const turnTools = (user: McpUser) => allowedTools(user).filter((name) => !/pedidos|cargues|saldos|cliente$|resumen_hoy/.test(name));

describe("allowedTools", () => {
  it("gives nothing without a turn flag, even to the dispatcher", () => {
    expect(allowedTools(mcpUser())).toEqual([]);
    expect(turnTools(mcpUser({ role: "dispatcher" }))).toEqual([]);
  });

  it("gives an enturnadora the two reads", () => {
    expect(allowedTools(mcpUser({ enturn: true }))).toEqual(["turnos_por_fecha", "solicitudes_pendientes", "resumen_hoy"]);
  });

  it("adds suggestions for the turn admin and alerts for the dispatcher", () => {
    expect(allowedTools(mcpUser({ admin: true }))).toEqual(["turnos_por_fecha", "solicitudes_pendientes", "sugerir_vehiculo", "resumen_hoy"]);
    expect(turnTools(mcpUser({ enturn: true, role: "dispatcher" }))).toEqual(["turnos_por_fecha", "solicitudes_pendientes", "alertas_clientes"]);
  });
});

describe("turnsByDate", () => {
  it("lists the requests of a day with their active stops, in Bogotá time", async () => {
    const result = await queries().turnsByDate(mcpUser({ enturn: true }), { desde: "2026-12-23" });
    expect(result.total).toBe(2);
    expect(result.dias).toHaveLength(1);
    expect(result.dias[0].solicitudes[0]).toEqual({
      id: 10,
      estado: "en_camino",
      origen: "anticipada",
      vehiculo: "TRN084",
      solicitante: "Ana",
      hora_requerida: "2026-12-23 08:30",
      salida: "2026-12-23 09:00",
      llegada: null,
      paradas: [{ parada_id: 1, lugar: "Calle 1\nTunja - Boyacá", remision: "CEM-320", toneladas: 12 }],
    });
  });

  it("filters by a city or a place, ignoring case and accents", async () => {
    const result = await queries().turnsByDate(mcpUser({ enturn: true }), { desde: "2026-12-23", lugar: "chiquinquira" });
    expect(result.dias.flatMap((d) => d.solicitudes.map((s) => s.id))).toEqual([11]);
    const none = await queries().turnsByDate(mcpUser({ enturn: true }), { desde: "2026-12-23", lugar: "Bogotá" });
    expect(none.total).toBe(0);
  });

  it("paginates across days", async () => {
    const result = await queries().turnsByDate(mcpUser({ admin: true }), { desde: "2026-12-23", hasta: "2026-12-24", limite: 1, offset: 2 });
    expect(result.total).toBe(3);
    expect(result.siguiente_offset).toBeNull();
    expect(result.dias.map((d) => [d.fecha, d.solicitudes.map((s) => s.id)])).toEqual([["2026-12-24", [20]]]);
  });

  it("refuses impossible dates, reversed ranges and ranges over 31 days", async () => {
    const user = mcpUser({ enturn: true });
    await expect(queries().turnsByDate(user, { desde: "2026-02-31" })).rejects.toThrow("Fecha inválida");
    await expect(queries().turnsByDate(user, { desde: "2026-12-23", hasta: "2026-12-22" })).rejects.toThrow("anterior");
    await expect(queries().turnsByDate(user, { desde: "2026-11-01", hasta: "2026-12-02" })).rejects.toThrow("31");
  });

  it("refuses a user without a turn flag", async () => {
    await expect(queries().turnsByDate(mcpUser(), { desde: "2026-12-23" })).rejects.toThrow("permiso");
  });
});

describe("pendingRequests", () => {
  it("defaults to today in Bogotá and keeps only the pending ones", async () => {
    const result = await queries().pendingRequests(mcpUser({ enturn: true }), {});
    expect(result.fecha).toBe("2026-12-23");
    expect(result.solicitudes.map((s) => s.id)).toEqual([11]);
  });

  it("is empty on a date without jornada and refuses without a flag", async () => {
    expect((await queries().pendingRequests(mcpUser({ admin: true }), { fecha: "2027-01-05" })).total).toBe(0);
    await expect(queries().pendingRequests(mcpUser(), {})).rejects.toThrow("permiso");
  });
});

describe("clientAlerts", () => {
  it("returns the overdue clients to the dispatcher", async () => {
    const result = await queries().clientAlerts(mcpUser({ enturn: true, role: "dispatcher" }), {});
    expect(result.clientes).toEqual([{ cliente: "Agro El Rosal", nit: "900", ultima_llegada: "2026-12-01", dias: 22 }]);
  });

  it("refuses every other role", async () => {
    await expect(queries().clientAlerts(mcpUser({ admin: true, role: "superadmin" }), {})).rejects.toThrow("permiso");
  });
});

describe("suggestVehicles", () => {
  it("ranks the vehicles for the request", async () => {
    const result = await queries().suggestVehicles(mcpUser({ admin: true }), { solicitud_id: 11 });
    expect(result.vehiculos.map((v) => [v.placa, v.estado])).toEqual([
      ["AAA111", "fits"],
      ["TRN084", "fits"],
      ["BBB222", "short"],
    ]);
    expect(result.vehiculos[1]).toMatchObject({ viajes: 1, carga_dia: 12, en_camino_desde: "2026-12-23 09:00" });
  });

  it("refuses non-admins, unknown requests and requests that already left", async () => {
    await expect(queries().suggestVehicles(mcpUser({ enturn: true }), { solicitud_id: 11 })).rejects.toThrow("permiso");
    await expect(queries().suggestVehicles(mcpUser({ admin: true }), { solicitud_id: 999 })).rejects.toThrow("no existe");
    await expect(queries().suggestVehicles(mcpUser({ admin: true }), { solicitud_id: 10 })).rejects.toThrow("pendiente o asignada");
  });
});
