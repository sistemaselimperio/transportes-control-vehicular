/**
 * Remote MCP endpoint (Streamable HTTP, stateless, read-only). Only POST is exported: there are no
 * sessions to resume or close. Protocol revisions from 2025 are served too (the SDK's default), which
 * is what current MCP clients speak.
 */
import { requireMcpAuth } from "@better-auth/mcp";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { auth } from "@/lib/auth";
import { MCP_READ_SCOPE, resolveMcpResource } from "@/lib/mcp-config";
import { createCashMcpQueries } from "@/modules/mcp/application/cash-mcp-queries";
import { createFleetMcpQueries } from "@/modules/mcp/application/fleet-mcp-queries";
import { createHrMcpQueries } from "@/modules/mcp/application/hr-mcp-queries";
import { createLogbookMcpQueries } from "@/modules/mcp/application/logbook-mcp-queries";
import { createMcpServer } from "@/modules/mcp/application/mcp-server";
import { createOrdersLoadsMcpQueries } from "@/modules/mcp/application/orders-loads-mcp-queries";
import { createTurnMcpQueries } from "@/modules/mcp/application/turn-mcp-queries";
import { loadMcpUser, mcpRepository } from "@/modules/mcp/infrastructure/mcp-repository";

const queries = {
  turns: createTurnMcpQueries(mcpRepository, () => new Date()),
  cash: createCashMcpQueries(mcpRepository),
  logbook: createLogbookMcpQueries(mcpRepository),
  commercial: createOrdersLoadsMcpQueries(mcpRepository),
  hr: createHrMcpQueries(mcpRepository, () => new Date()),
  fleet: createFleetMcpQueries(mcpRepository, () => new Date()),
};

export const POST = requireMcpAuth(
  auth,
  async (request, claims) => {
    const user = typeof claims.sub === "string" ? await loadMcpUser(claims.sub) : null;
    if (!user) return Response.json({ error: "Sin acceso" }, { status: 403 });
    return createMcpHandler(() => createMcpServer(user, queries)).fetch(request);
  },
  { resource: resolveMcpResource(process.env), requiredScopes: [MCP_READ_SCOPE] },
);
