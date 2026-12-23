/**
 * Remote MCP endpoint (Streamable HTTP, stateless, read-only). Only POST is exported: there are no
 * sessions to resume or close. Protocol revisions from 2025 are served too (the SDK's default), which
 * is what current MCP clients speak.
 */
import { requireMcpAuth } from "@better-auth/mcp";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { auth } from "@/lib/auth";
import { MCP_READ_SCOPE, resolveMcpResource } from "@/lib/mcp-config";
import { createTurnMcpServer } from "@/modules/mcp/application/mcp-server";
import { createTurnMcpQueries } from "@/modules/mcp/application/turn-mcp-queries";
import { loadMcpUser, mcpRepository } from "@/modules/mcp/infrastructure/mcp-repository";

const queries = createTurnMcpQueries(mcpRepository, () => new Date());

export const POST = requireMcpAuth(
  auth,
  async (request, claims) => {
    const user = typeof claims.sub === "string" ? await loadMcpUser(claims.sub) : null;
    if (!user) return Response.json({ error: "Sin acceso" }, { status: 403 });
    return createMcpHandler(() => createTurnMcpServer(user, queries)).fetch(request);
  },
  { resource: resolveMcpResource(process.env), requiredScopes: [MCP_READ_SCOPE] },
);
