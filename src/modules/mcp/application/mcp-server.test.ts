import { createMcpHandler } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import { createCashMcpQueries } from "./cash-mcp-queries";
import { createCoteroMcpQueries } from "./cotero-mcp-queries";
import { createFleetMcpQueries } from "./fleet-mcp-queries";
import { createHrMcpQueries } from "./hr-mcp-queries";
import { day, fakeRepository, fakeTurnStore, mcpUser, orderRow, turn, turnRecord } from "./fake-repository";
import { createLogbookMcpQueries } from "./logbook-mcp-queries";
import { createMaintenanceMcpQueries } from "./maintenance-mcp-queries";
import { createOrdersLoadsMcpQueries } from "./orders-loads-mcp-queries";
import type { McpUser } from "./mcp-access";
import { createMcpServer } from "./mcp-server";
import { createTodayMcpQueries } from "./today-mcp-queries";
import { createTurnMcpQueries } from "./turn-mcp-queries";
import { createTurnMcpWrites } from "./turn-mcp-writes";

const repository = fakeRepository({
  days: [day(1, "2026-12-23")],
  turns: { 1: [turn(10)] },
  pettyCash: { u1: { initialBalance: 700, ledgers: [] } },
  orders: [orderRow(5)],
});
const store = () => fakeTurnStore({ turns: [turnRecord(10, { status: "asignado", vehicleId: 5 })] });
const writesOf = ({ ports, repository }: ReturnType<typeof store>) =>
  createTurnMcpWrites({ ports, repository, invalidate: () => {}, clock: () => new Date("2026-11-27T15:00:00Z") });

const now = () => new Date("2026-12-23T15:00:00Z");
const queries = {
  today: createTodayMcpQueries(
    {
      turns: createTurnMcpQueries(repository, now),
      commercial: createOrdersLoadsMcpQueries(repository),
      fleet: createFleetMcpQueries(repository, now),
      cash: createCashMcpQueries(repository),
    },
    now,
  ),
  coteros: createCoteroMcpQueries(repository),
  maintenance: createMaintenanceMcpQueries(repository, now),
  turnWrites: writesOf(store()),
  turns: createTurnMcpQueries(repository, () => new Date("2026-12-23T15:00:00Z")),
  cash: createCashMcpQueries(repository),
  logbook: createLogbookMcpQueries(repository),
  commercial: createOrdersLoadsMcpQueries(repository),
  hr: createHrMcpQueries(repository, () => new Date("2026-12-23T15:00:00Z")),
  fleet: createFleetMcpQueries(repository, () => new Date("2026-12-23T15:00:00Z")),
};

/** One 2025-era JSON-RPC request through the same stateless handler the route mounts. */
async function rpc(user: McpUser, method: string, params: Record<string, unknown> = {}, turnWrites = queries.turnWrites) {
  const handler = createMcpHandler(() => createMcpServer(user, { ...queries, turnWrites }));
  const response = await handler.fetch(
    new Request("http://localhost/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
  const body = await response.text();
  const data = body.split("\n").find((line) => line.startsWith("data:"));
  return JSON.parse(data ? data.slice(5) : body);
}

const toolNames = async (user: McpUser) => ((await rpc(user, "tools/list")).result.tools as Array<{ name: string }>).map((t) => t.name);

describe("MCP server", () => {
  it("ends a request to wait for changes at once, so it does not hold a serverless function open", async () => {
    const meta = {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientInfo": { name: "probe", version: "1" },
      "io.modelcontextprotocol/clientCapabilities": {},
    };
    const response = await createMcpHandler(() => createMcpServer(mcpUser({ admin: true }), queries)).fetch(
      new Request("http://localhost/api/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": "2026-07-28",
          "mcp-method": "subscriptions/listen",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "subscriptions/listen", params: { _meta: meta, notifications: { toolsListChanged: true } } }),
      }),
    );
    const body = await Promise.race([response.text(), new Promise<string>((resolve) => setTimeout(() => resolve("still open"), 1000))]);
    expect(response.status).toBe(200);
    expect(body).toContain('"resultType":"complete"');
  });

  it("lists only the tools the user may use", async () => {
    expect(await toolNames(mcpUser({ enturn: true }))).toEqual(["turnos_por_fecha", "solicitudes_pendientes", "resumen_hoy"]);
    expect(await toolNames(mcpUser({ admin: true, role: "dispatcher" }))).toEqual([
      "turnos_por_fecha",
      "solicitudes_pendientes",
      "alertas_clientes",
      "sugerir_vehiculo",
      "pedidos_por_fecha",
      "pedidos_por_cargar",
      "cargues_por_fecha",
      "saldos_transporte",
      "buscar_cliente",
      "resumen_hoy",
    ]);
    expect(await toolNames(mcpUser())).toEqual([]);
  });

  it("lists the cash and logbook tools by flag and role", async () => {
    expect(await toolNames(mcpUser({ pettyCash: true, dailyCash: true, role: "admin" }))).toEqual([
      "resumen_caja_menor",
      "gastos_caja_menor",
      "efk_pendientes",
      "caja_diaria",
      "bitacora_vehiculo",
      "resumen_bitacora",
      "vehiculos",
      "vehiculo",
      "vencimientos_flota",
      "preoperacionales",
      "partes_diarios",
      "conductores",
      "resumen_hoy",
      "mantenimiento_vehiculo",
      "mantenimientos_pendientes",
    ]);
  });

  it("lists the order, load and client tools for the commercial roles only", async () => {
    const tools = ["pedidos_por_fecha", "pedidos_por_cargar", "cargues_por_fecha", "saldos_transporte", "buscar_cliente"];
    const listed = [...tools, "resumen_hoy"];
    expect(await toolNames(mcpUser({ role: "loader" }))).toEqual(listed);
    expect(await toolNames(mcpUser({ role: "dispatcher" }))).toEqual(listed);
    expect((await toolNames(mcpUser({ role: "superadmin" }))).filter((n) => tools.includes(n))).toEqual(tools);
    for (const role of ["admin", "staff", "assistant", "hr"] as const) {
      expect((await toolNames(mcpUser({ role }))).filter((n) => tools.includes(n))).toEqual([]);
    }
  });

  it("lists the cotero tools by their flag only", async () => {
    expect(await toolNames(mcpUser({ coteros: true }))).toEqual(["pagos_coteros", "saldo_coteros"]);
  });

  it("answers the daily summary with only what the user may see", async () => {
    const { result } = await rpc(mcpUser({ role: "loader" }), "tools/call", { name: "resumen_hoy", arguments: {} });
    expect(Object.keys(JSON.parse(result.content[0].text))).toEqual(["fecha", "cargues", "pedidos_por_cargar"]);
  });

  it("answers an order call", async () => {
    const { result } = await rpc(mcpUser({ role: "loader" }), "tools/call", { name: "pedidos_por_fecha", arguments: { desde: "2026-12-23" } });
    expect(JSON.parse(result.content[0].text)).toMatchObject({ total: 1, pedidos: [{ id: 5, estado: "pendiente" }] });
  });

  it("ignores a user id sent as an argument", async () => {
    const { result } = await rpc(mcpUser({ pettyCash: true, userId: "u2" }), "tools/call", { name: "resumen_caja_menor", arguments: { userId: "u1" } });
    expect(JSON.parse(result.content[0].text)).toMatchObject({ saldo_actual: 0 });
  });

  it("answers a call with compact JSON", async () => {
    const { result } = await rpc(mcpUser({ enturn: true }), "tools/call", { name: "solicitudes_pendientes", arguments: {} });
    expect(JSON.parse(result.content[0].text)).toMatchObject({ fecha: "2026-12-23", total: 1 });
  });

  it("reports a refused read as a tool error", async () => {
    const { result } = await rpc(mcpUser({ enturn: true }), "tools/call", { name: "turnos_por_fecha", arguments: { desde: "2026-02-31" } });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Fecha inválida");
  });

  it("cannot call a tool that is not listed", async () => {
    const response = await rpc(mcpUser({ enturn: true }), "tools/call", { name: "sugerir_vehiculo", arguments: { solicitud_id: 10 } });
    expect(response.error ?? response.result?.isError).toBeTruthy();
  });

  const writeTools = ["asignar_vehiculo", "marcar_salida", "marcar_llegada", "deshacer_salida", "deshacer_llegada", "marcar_no_cumplido", "cancelar_solicitud", "cancelar_parada", "cambiar_fecha", "ventana_recepcion"];
  const writes = async (user: McpUser) => (await toolNames(user)).filter((name) => writeTools.includes(name));

  it("lists the write tools only with the write scope and the permission", async () => {
    expect(await writes(mcpUser({ admin: true, write: true }))).toEqual(writeTools);
    expect(await writes(mcpUser({ enturn: true, write: true }))).toEqual(["cancelar_solicitud", "cancelar_parada"]);
    expect(await writes(mcpUser({ admin: true }))).toEqual([]);
    expect(await writes(mcpUser({ enturn: true }))).toEqual([]);
    expect(await writes(mcpUser({ role: "superadmin", write: true }))).toEqual([]);
  });

  it("annotates the write tools as writes, and the ones that cannot be undone as destructive", async () => {
    const { result } = await rpc(mcpUser({ admin: true, write: true }), "tools/list");
    const tools = (result.tools as Array<{ name: string; annotations: Record<string, boolean> }>).filter((t) => writeTools.includes(t.name));
    expect(tools.every((t) => t.annotations.readOnlyHint === false && t.annotations.idempotentHint === true)).toBe(true);
    expect(tools.filter((t) => t.annotations.destructiveHint).map((t) => t.name)).toEqual(["marcar_no_cumplido", "cancelar_solicitud", "cancelar_parada"]);
  });

  it("cannot call a write tool without the write scope", async () => {
    const data = store();
    const response = await rpc(mcpUser({ admin: true }), "tools/call", { name: "marcar_salida", arguments: { solicitud_id: 10 } }, writesOf(data));
    expect(response.error ?? response.result?.isError).toBeTruthy();
    expect(data.calls.transitions).toEqual([]);
  });

  it("performs a write and answers the updated request", async () => {
    const data = store();
    const { result } = await rpc(mcpUser({ admin: true, write: true }), "tools/call", { name: "marcar_salida", arguments: { solicitud_id: 10 } }, writesOf(data));
    expect(JSON.parse(result.content[0].text)).toMatchObject({ id: 10, fecha: "2026-11-27", estado: "en_camino" });
  });

  it("passes a turn rule through as the tool error", async () => {
    const { result } = await rpc(mcpUser({ admin: true, write: true }), "tools/call", { name: "marcar_salida", arguments: { solicitud_id: 99 } }, writesOf(store()));
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe("La solicitud ya no existe. Recarga la página.");
  });
});
