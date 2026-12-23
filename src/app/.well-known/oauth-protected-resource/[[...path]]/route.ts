/**
 * RFC 9728 metadata of the MCP endpoint, at the root and at the resource's path. The MCP plugin builds
 * it; the request only has to reach the auth handler, which lives under /api/auth.
 */
import { auth } from "@/lib/auth";

export function GET(request: Request) {
  return auth.handler(request);
}
