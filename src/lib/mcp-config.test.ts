import { describe, expect, it } from "vitest";
import { grantsTurnWrite, MCP_WRITE_SCOPE, requestsTurnWrite, resolveMcpResource } from "./mcp-config";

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

describe("turn write scope", () => {
  it("is granted only by a token that carries it", () => {
    expect(MCP_WRITE_SCOPE).toBe("turns:write");
    expect(grantsTurnWrite("turns:read turns:write offline_access")).toBe(true);
    expect(grantsTurnWrite("turns:read offline_access")).toBe(false);
    expect(grantsTurnWrite("turns:writes")).toBe(false);
    expect(grantsTurnWrite(undefined)).toBe(false);
  });

  it("warns on consent when the app asks to write, or does not say what it asks", () => {
    expect(requestsTurnWrite("turns:read turns:write")).toBe(true);
    expect(requestsTurnWrite("turns:read offline_access")).toBe(false);
    expect(requestsTurnWrite(undefined)).toBe(true);
    expect(requestsTurnWrite(["turns:read"])).toBe(true);
  });
});
