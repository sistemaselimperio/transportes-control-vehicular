import { describe, expect, it } from "vitest";
import { resolveMcpResource } from "./mcp-config";

describe("resolveMcpResource", () => {
  it("prefers the explicit resource URL", () => {
    expect(resolveMcpResource({ MCP_RESOURCE_URL: "https://mcp.example.com/api/mcp", BETTER_AUTH_URL: "https://app.example.com" })).toBe("https://mcp.example.com/api/mcp");
  });

  it("derives it from the auth base URL, ignoring a trailing slash", () => {
    expect(resolveMcpResource({ BETTER_AUTH_URL: "https://app.example.com/" })).toBe("https://app.example.com/api/mcp");
  });

  it("accepts http only on loopback hosts", () => {
    expect(resolveMcpResource({ BETTER_AUTH_URL: "http://localhost:3000" })).toBe("http://localhost:3000/api/mcp");
  });

  it("falls back to localhost instead of breaking sign-in on a missing or unusable URL", () => {
    const fallback = "http://localhost:3000/api/mcp";
    expect(resolveMcpResource({})).toBe(fallback);
    expect(resolveMcpResource({ BETTER_AUTH_URL: "http://app.example.com" })).toBe(fallback);
    expect(resolveMcpResource({ MCP_RESOURCE_URL: "not a url" })).toBe(fallback);
  });
});
