/** The canonical URL of the MCP endpoint: tokens are issued for it and only accepted with it as audience. Pure. */

const LOCAL_RESOURCE = "http://localhost:3000/api/mcp";
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** What the OAuth plugin accepts: https (http only on loopback), no query, fragment or credentials. */
function isValidResource(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  if (url.username || url.password || url.search || url.hash) return false;
  return url.protocol === "https:" || (url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname));
}

/**
 * `MCP_RESOURCE_URL`, else `BETTER_AUTH_URL` + "/api/mcp". The plugin throws on an unusable URL while the
 * auth instance is built, which would take sign-in down with it, so this falls back to localhost instead:
 * only the MCP endpoint stops working on a misconfigured deployment.
 */
export function resolveMcpResource(env: Readonly<Record<string, string | undefined>>): string {
  const base = env.BETTER_AUTH_URL?.replace(/\/+$/, "");
  const candidate = env.MCP_RESOURCE_URL || (base ? `${base}/api/mcp` : "");
  return isValidResource(candidate) ? candidate : LOCAL_RESOURCE;
}

/** The scope every MCP access token must carry. */
export const MCP_READ_SCOPE = "turns:read";
