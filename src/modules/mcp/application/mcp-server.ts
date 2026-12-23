/** The MCP server of one request: it registers only the tools its user may use. */
import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import { ForbiddenError } from "@/lib/permissions";
import { allowedTools, DEFAULT_LIMIT, DEFAULT_SUGGESTIONS, MAX_LIMIT, MAX_QUERY_DAYS, McpQueryError, type McpUser, type TurnMcpQueries } from "./turn-mcp-queries";

const date = z.string().describe("Fecha AAAA-MM-DD");
const limite = z.number().int().min(1).max(MAX_LIMIT).optional().describe(`Máximo de resultados (por defecto ${DEFAULT_LIMIT})`);
const offset = z.number().int().min(0).optional().describe("Resultados a saltar (usa siguiente_offset)");

/** Every tool only reads this app's data. */
const annotations = { readOnlyHint: true, openWorldHint: false };

async function answer(read: () => Promise<unknown>) {
  try {
    return { content: [{ type: "text" as const, text: JSON.stringify(await read()) }] };
  } catch (e) {
    // Only the messages written for the user leave the server.
    const known = e instanceof McpQueryError || e instanceof ForbiddenError;
    if (!known) console.error("MCP tool failed", e);
    return { isError: true, content: [{ type: "text" as const, text: known ? (e as Error).message : "No se pudo completar la consulta." }] };
  }
}

export function createTurnMcpServer(user: McpUser, queries: TurnMcpQueries): McpServer {
  // The capability is declared up front so that a user without tools gets an empty list, not an error.
  const server = new McpServer({ name: "transportes-enturnamientos", version: "1.0.0" }, { capabilities: { tools: {} } });
  const allowed = new Set(allowedTools(user));

  if (allowed.has("turnos_por_fecha")) {
    server.registerTool(
      "turnos_por_fecha",
      {
        description: `Solicitudes de carro (enturnamientos) por día, con estado, vehículo, horas y paradas. Rango máximo de ${MAX_QUERY_DAYS} días.`,
        inputSchema: z.object({ desde: date, hasta: date.optional(), lugar: z.string().max(100).optional().describe("Ciudad o parte de la dirección"), limite, offset }),
        annotations,
      },
      (input) => answer(() => queries.turnsByDate(user, input)),
    );
  }
  if (allowed.has("solicitudes_pendientes")) {
    server.registerTool(
      "solicitudes_pendientes",
      {
        description: "Solicitudes pendientes (sin vehículo) de una fecha; por defecto hoy.",
        inputSchema: z.object({ fecha: date.optional(), limite, offset }),
        annotations,
      },
      (input) => answer(() => queries.pendingRequests(user, input)),
    );
  }
  if (allowed.has("alertas_clientes")) {
    server.registerTool(
      "alertas_clientes",
      { description: "Clientes sin llegadas recientes, del más atrasado al menos.", inputSchema: z.object({ limite, offset }), annotations },
      (input) => answer(() => queries.clientAlerts(user, input)),
    );
  }
  if (allowed.has("sugerir_vehiculo")) {
    server.registerTool(
      "sugerir_vehiculo",
      {
        description: "Vehículos sugeridos para una solicitud pendiente o asignada, los que mejor se ajustan primero.",
        inputSchema: z.object({
          solicitud_id: z.number().int().positive().describe("Id de la solicitud"),
          limite: z.number().int().min(1).max(MAX_LIMIT).optional().describe(`Máximo de vehículos (por defecto ${DEFAULT_SUGGESTIONS})`),
        }),
        annotations,
      },
      (input) => answer(() => queries.suggestVehicles(user, input)),
    );
  }
  return server;
}
