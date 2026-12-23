/** The paths served without a session (see `proxy.ts`) and the headers the sensitive ones carry. */

// The signing links are /firmar/<token>; the token is validated by the page itself.
const SIGNING_PATH = /^\/firmar\/[^/]+$/;
// OAuth discovery documents (RFC 9728 and RFC 8414), read by MCP clients before they have any token.
const OAUTH_METADATA_PATH = /^\/\.well-known\/oauth-(protected-resource|authorization-server)(\/|$)/;

export function isPublicPath(pathname: string): boolean {
  // A cookie may belong to a session that no longer exists, so /login is never redirected: the page validates the real session.
  // /preoperacional: drivers fill the daily inspection in without an account; its server action posts to this same path.
  // /firmar/<token>: a worker signs a document shared with them; its server action posts to the same path.
  // /api/syscafe/efk: the local SysCafé agent posts with no session; the route checks its own bearer key.
  // /api/mcp: MCP clients send a bearer token, never a cookie; the route verifies it.
  if (pathname === "/api/mcp" || OAUTH_METADATA_PATH.test(pathname)) return true;
  return pathname === "/login" || pathname === "/preoperacional" || pathname === "/api/syscafe/efk" || SIGNING_PATH.test(pathname);
}

/** A signing page shows a person's document: never cached, never indexed. */
export function publicPageHeaders(pathname: string): Record<string, string> {
  return SIGNING_PATH.test(pathname) ? { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } : {};
}
