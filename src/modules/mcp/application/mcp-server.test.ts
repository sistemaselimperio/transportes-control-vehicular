import { createMcpHandler } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import { day, fakeRepository, mcpUser, turn } from "./fake-repository";
import { createTurnMcpServer } from "./mcp-server";
import { createTurnMcpQueries, type McpUser } from "./turn-mcp-queries";

const queries = createTurnMcpQueries(fakeRepository({ days: [day(1, "2026-12-23")], turns: { 1: [turn(10)] } }), () => new Date("2026-12-23T15:00:00Z"));

/** One 2025-era JSON-RPC request through the same stateless handler the route mounts. */
async function rpc(user: McpUser, method: string, params: Record<string, unknown> = {}) {
  const handler = createMcpHandler(() => createTurnMcpServer(user, queries));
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

describe("turn MCP server", () => {
  it("lists only the tools the user may use", async () => {
    expect(await toolNames(mcpUser({ enturn: true }))).toEqual(["turnos_por_fecha", "solicitudes_pendientes"]);
    expect(await toolNames(mcpUser({ admin: true, role: "dispatcher" }))).toEqual(["turnos_por_fecha", "solicitudes_pendientes", "alertas_clientes", "sugerir_vehiculo"]);
    expect(await toolNames(mcpUser())).toEqual([]);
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
});
