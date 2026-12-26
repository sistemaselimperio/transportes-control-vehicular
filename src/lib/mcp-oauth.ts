/** The better-auth plugins that make this app the OAuth authorization server of its MCP endpoint. */
import { mcp } from "@better-auth/mcp";
import { jwt } from "better-auth/plugins";
import { MCP_READ_SCOPE, MCP_WRITE_SCOPE } from "@/lib/mcp-config";

/** `offline_access` gives MCP clients a refresh token, so users do not authorize again every hour. */
const MCP_SCOPES = [MCP_READ_SCOPE, MCP_WRITE_SCOPE, "offline_access"];

export function mcpOAuthPlugins(resource: string) {
  return [
    // Signs the access tokens. No JWT header on session reads: nothing consumes it.
    jwt({ disableSettingJwtHeader: true }),
    mcp({
      resource,
      loginPage: "/login",
      consentPage: "/consent",
      scopes: MCP_SCOPES,
      // MCP clients register themselves before anybody signs in. A registered client gets nothing until
      // a user signs in and allows it on the consent page.
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      // Desktop clients (Claude Code, MCP Inspector) use http://localhost callbacks without saying they are native.
      clientRegistrationDefaultApplicationType: "infer",
      grantTypes: ["authorization_code", "refresh_token"],
      // Signed-in users do not manage OAuth clients.
      clientPrivileges: () => false,
    }),
  ] as const;
}
