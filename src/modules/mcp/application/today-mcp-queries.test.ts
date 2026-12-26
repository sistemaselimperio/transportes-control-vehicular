import { describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/permissions";
import { createCashMcpQueries } from "./cash-mcp-queries";
import { boxInput, day, fakeRepository, fleetVehicle, loadRow, mcpUser, orderRow, turn } from "./fake-repository";
import { createFleetMcpQueries } from "./fleet-mcp-queries";
import { allowedTools } from "./mcp-access";
import { createOrdersLoadsMcpQueries } from "./orders-loads-mcp-queries";
import { createTodayMcpQueries } from "./today-mcp-queries";
import { createTurnMcpQueries } from "./turn-mcp-queries";

const now = () => new Date("2026-12-26T15:00:00Z");

function todayOf(repository: ReturnType<typeof fakeRepository>) {
  return createTodayMcpQueries(
    {
      turns: createTurnMcpQueries(repository, now),
      commercial: createOrdersLoadsMcpQueries(repository),
      fleet: createFleetMcpQueries(repository, now),
      cash: createCashMcpQueries(repository),
    },
    now,
  );
}

const soat = { kind: null, expiresOn: "2026-12-01", notApplicable: false };
const repository = fakeRepository({
  days: [day(1, "2026-12-26")],
  turns: { 1: [turn(10, { status: "pendiente" }), turn(11, { status: "asignado" }), turn(12, { status: "pendiente" })] },
  loads: [loadRow(1, { date: "2026-12-26", tons: 30 }), loadRow(2, { date: "2026-12-25", tons: 99 })],
  orders: [orderRow(5)],
  fleet: { vehicles: [1, 2, 3, 4, 5, 6].map((id) => fleetVehicle(id, `TRN-00${id}`, { soat })) },
  pettyCash: { u1: { initialBalance: 700, ledgers: [] } },
  boxes: { u1: [boxInput(1, "2026-12-26")] },
  boxContents: { 1: { entries: [], counts: {} } },
});
const queries = todayOf(repository);

describe("resumen_hoy", () => {
  it("is listed only when the user can see at least one part", () => {
    for (const user of [mcpUser({ enturn: true }), mcpUser({ role: "loader" }), mcpUser({ role: "staff" }), mcpUser({ pettyCash: true }), mcpUser({ dailyCash: true }), mcpUser({ memberOf: "u9" })]) {
      expect(allowedTools(user)).toContain("resumen_hoy");
    }
    expect(allowedTools(mcpUser())).not.toContain("resumen_hoy");
    expect(allowedTools(mcpUser({ humanResources: true, coteros: true }))).not.toContain("resumen_hoy");
  });

  it("refuses a user with nothing to see", async () => {
    await expect(queries.summary(mcpUser())).rejects.toThrow(ForbiddenError);
  });

  it("omits every part the user cannot see", async () => {
    expect(await queries.summary(mcpUser({ enturn: true }))).toEqual({
      fecha: "2026-12-26",
      turnos: { total: 3, por_estado: { pendiente: 2, asignado: 1 }, solicitudes_pendientes: 2 },
    });
    expect(Object.keys(await queries.summary(mcpUser({ role: "staff" })))).toEqual(["fecha", "flota"]);
    expect(Object.keys(await queries.summary(mcpUser({ role: "loader" })))).toEqual(["fecha", "cargues", "pedidos_por_cargar"]);
  });

  it("summarizes every part the user sees", async () => {
    const answer = await queries.summary(mcpUser({ role: "superadmin", pettyCash: true, dailyCash: true }));
    expect(answer).toMatchObject({
      cargues: { cargues: 1, toneladas: 30 },
      pedidos_por_cargar: { total: 1 },
      // Each vehicle: an expired SOAT and three documents without data.
      flota: { total_alertas: 24, vencidas: 6, por_vencer: 18 },
      caja_menor: { saldo_actual: 700, por_revisar: 0 },
      caja_diaria: { creada: true },
    });
    expect(answer.flota?.principales).toHaveLength(5);
  });

  it("says today's cash box was not created", async () => {
    const answer = await todayOf(fakeRepository()).summary(mcpUser({ dailyCash: true }));
    expect(answer.caja_diaria).toEqual({ creada: false });
  });
});
