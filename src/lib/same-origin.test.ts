import { describe, expect, it } from "vitest";
import { isCrossSiteRequest } from "./same-origin";

const headers = (init: Record<string, string>) => new Headers({ host: "app.example.com", ...init });

describe("isCrossSiteRequest", () => {
  it("lets a same-origin browser request through", () => {
    expect(isCrossSiteRequest(headers({ origin: "https://app.example.com", "sec-fetch-site": "same-origin" }))).toBe(false);
  });

  it("uses the host the proxy forwarded", () => {
    const h = new Headers({ host: "internal:3000", "x-forwarded-host": "app.example.com", origin: "https://app.example.com" });
    expect(isCrossSiteRequest(h)).toBe(false);
  });

  it("refuses a request whose Origin is another site", () => {
    expect(isCrossSiteRequest(headers({ origin: "https://evil.example" }))).toBe(true);
  });

  it("refuses what the browser itself marks as cross-site", () => {
    expect(isCrossSiteRequest(headers({ "sec-fetch-site": "cross-site" }))).toBe(true);
  });

  it("refuses an Origin that cannot be parsed, including the opaque null origin", () => {
    expect(isCrossSiteRequest(headers({ origin: "null" }))).toBe(true);
  });

  it("lets a request without browser headers through: the session cookie still has to be valid", () => {
    expect(isCrossSiteRequest(headers({}))).toBe(false);
  });
});
