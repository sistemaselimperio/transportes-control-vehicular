/**
 * Remote MCP endpoint (Streamable HTTP, stateless). Reads need `turns:read`; the turn writes also need
 * `turns:write` and the user's own permission. Only POST is exported: there are no
 * sessions to resume or close. Protocol revisions from 2025 are served too (the SDK's default), which
 * is what current MCP clients speak.
 */
import { requireMcpAuth } from "@better-auth/mcp";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { expireAfterRoute } from "@/lib/cache-invalidation";
import { grantsTurnWrite, MCP_READ_SCOPE, MCP_WRITE_SCOPE, resolveMcpResource } from "@/lib/mcp-config";
import { createCashMcpQueries } from "@/modules/mcp/application/cash-mcp-queries";
import { createCoteroMcpQueries } from "@/modules/mcp/application/cotero-mcp-queries";
import { createFleetMcpQueries } from "@/modules/mcp/application/fleet-mcp-queries";
import { createHrMcpQueries } from "@/modules/mcp/application/hr-mcp-queries";
import { createLogbookMcpQueries } from "@/modules/mcp/application/logbook-mcp-queries";
import { createMaintenanceMcpQueries } from "@/modules/mcp/application/maintenance-mcp-queries";
import { handleMcpRequest, tracked, type WriteSignals } from "@/modules/mcp/application/mcp-request";
import { createMcpServer } from "@/modules/mcp/application/mcp-server";
import { createOrdersLoadsMcpQueries } from "@/modules/mcp/application/orders-loads-mcp-queries";
import { createTodayMcpQueries } from "@/modules/mcp/application/today-mcp-queries";
import { createTurnMcpQueries } from "@/modules/mcp/application/turn-mcp-queries";
import { createTurnMcpWrites } from "@/modules/mcp/application/turn-mcp-writes";
import { loadMcpUser, mcpRepository } from "@/modules/mcp/infrastructure/mcp-repository";
import { turnRepository } from "@/modules/turns/infrastructure/turn-repository";

const now = () => new Date();
const areas = {
  turns: createTurnMcpQueries(mcpRepository, now),
  cash: createCashMcpQueries(mcpRepository),
  logbook: createLogbookMcpQueries(mcpRepository),
  commercial: createOrdersLoadsMcpQueries(mcpRepository),
  hr: createHrMcpQueries(mcpRepository, now),
  fleet: createFleetMcpQueries(mcpRepository, now),
  coteros: createCoteroMcpQueries(mcpRepository),
  maintenance: createMaintenanceMcpQueries(mcpRepository, now),
};
const queries = { ...areas, today: createTodayMcpQueries(areas, now) };

/** The same invalidation the web does after a turn write, with the calls a Route Handler allows. */
function invalidateTurns() {
  expireAfterRoute({ kind: "turn" });
  revalidatePath("/enturnamientos");
}

export const POST = requireMcpAuth(
  auth,
  async (request, claims) => {
    const user = typeof claims.sub === "string" ? await loadMcpUser(claims.sub) : null;
    if (!user) return Response.json({ error: "Sin acceso" }, { status: 403 });
    const granted = { ...user, canWriteTurns: grantsTurnWrite(claims.scope) };
    const serverFor = (signals: WriteSignals) =>
      createMcpServer(granted, {
        ...queries,
        turnWrites: tracked(createTurnMcpWrites({ ports: turnRepository, repository: mcpRepository, invalidate: signals.changed, clock: () => new Date() }), signals),
      });
    return handleMcpRequest(request, serverFor, invalidateTurns);
  },
  // Only reading is required to connect; the challenge also names writing so that apps ask the user for both.
  { resource: resolveMcpResource(process.env), requiredScopes: [MCP_READ_SCOPE], challengeScopes: [MCP_READ_SCOPE, MCP_WRITE_SCOPE] },
);
