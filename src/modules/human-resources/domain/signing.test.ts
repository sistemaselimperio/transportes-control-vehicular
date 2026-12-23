import { describe, expect, it } from "vitest";
import { MAX_SIGNATURE_CHARS, SIGNING_LINK_TTL_MS, buildSigningView, canRenewSigningLink, isSigningLinkExpired, signingLinkExpiresAt, parseSignature, parseSigningToken } from "./signing";

const TOKEN = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const PNG = `data:image/png;base64,${"iVBORw0KGgo".repeat(4)}`;

describe("parseSigningToken", () => {
  it("accepts a uuid and lowercases it", () => {
    expect(parseSigningToken(TOKEN.toUpperCase())).toBe(TOKEN);
  });

  it.each([undefined, null, 42, "", "not-a-uuid", `${TOKEN}x`, ` ${TOKEN}`, "3f2504e0-4f89-41d3-9a0c", {}])("rejects %j", (value) => {
    expect(parseSigningToken(value)).toBeNull();
  });
});

describe("parseSignature", () => {
  it("accepts a png data url", () => {
    expect(parseSignature(PNG)).toBe(PNG);
  });

  it.each([
    ["not a string", 12],
    ["empty", ""],
    ["a jpeg", "data:image/jpeg;base64,AAAA"],
    ["an svg", "data:image/svg+xml;base64,AAAA"],
    ["no prefix", "iVBORw0KGgo"],
    ["an empty body", "data:image/png;base64,"],
    ["characters outside base64", 'data:image/png;base64,AAAA"><script>'],
    ["spaces in the body", "data:image/png;base64,AA AA"],
  ])("rejects %s", (_label, value) => {
    expect(parseSignature(value)).toBeNull();
  });

  it("accepts up to the size limit and rejects one more character", () => {
    const prefix = "data:image/png;base64,";
    const atLimit = prefix + "A".repeat(MAX_SIGNATURE_CHARS - prefix.length);
    expect(parseSignature(atLimit)).toBe(atLimit);
    expect(parseSignature(`${atLimit}A`)).toBeNull();
  });
});

describe("buildSigningView", () => {
  const base = { employeeName: "Luis Pineda", signedAt: null, firma: null, createdAt: new Date("2026-01-01T10:00:00Z") };

  it("returns null for a kind that cannot be signed", () => {
    expect(buildSigningView({ ...base, kind: "contrato", data: { input: {} } }, null)).toBeNull();
    expect(buildSigningView({ ...base, kind: "desconocido", data: {} }, null)).toBeNull();
  });

  it("carries only what the page shows", () => {
    const view = buildSigningView({ ...base, kind: "dotacion", data: { input: { a: 1 } }, id: "x", employeeId: "y", createdBy: "z" } as never, "data:image/png;base64,AAAA");
    expect(view).toEqual({
      kind: "dotacion",
      employeeName: "Luis Pineda",
      data: { input: { a: 1 } },
      firma: null,
      signed: false,
      signedAt: null,
      logoUrl: "data:image/png;base64,AAAA",
    });
  });

  it("shows a payroll receipt without its internal logo reference", () => {
    const view = buildSigningView({ ...base, kind: "nomina", data: { input: { a: 1 }, calc: { neto: 2 }, logoRef: "company-id" } }, null);
    expect(view?.data).toEqual({ input: { a: 1 }, calc: { neto: 2 } });
  });

  it("marks a signed document and keeps its signature", () => {
    const view = buildSigningView({ ...base, kind: "dotacion", data: { input: {} }, signedAt: new Date("2026-01-01"), firma: PNG }, null);
    expect(view?.signed).toBe(true);
    expect(view?.firma).toBe(PNG);
    expect(view?.signedAt).toBe("2026-01-01T00:00:00.000Z");
  });

  it("fills the defaults of a liquidation shared before some fields existed", () => {
    const view = buildSigningView({ ...base, kind: "liquidacion", data: { input: { nombre: "Luis" }, calc: { total: 1 } } }, null);
    const data = view?.data as { input: { nombre: string; divCesantias: number; tasaIntereses: number }; calc: { total: number } };
    expect(data.input.nombre).toBe("Luis");
    expect(data.input.divCesantias).toBe(360);
    expect(data.input.tasaIntereses).toBe(0.12);
    expect(data.calc).toEqual({ total: 1 });
  });
});

describe("isSigningLinkExpired", () => {
  const created = new Date("2026-01-01T10:00:00Z");

  it("lasts one hour", () => {
    expect(SIGNING_LINK_TTL_MS).toBe(3_600_000);
    expect(signingLinkExpiresAt(created).toISOString()).toBe("2026-01-01T11:00:00.000Z");
  });

  it("is open one millisecond before the hour and expired exactly at it", () => {
    expect(isSigningLinkExpired(created, new Date("2026-01-01T10:59:59.999Z"))).toBe(false);
    expect(isSigningLinkExpired(created, new Date("2026-01-01T11:00:00.000Z"))).toBe(true);
  });

  it("accepts an ISO string for the creation time", () => {
    expect(isSigningLinkExpired("2026-01-01T10:00:00Z", new Date("2026-01-01T12:00:00Z"))).toBe(true);
  });
});

describe("a renewed link", () => {
  const created = new Date("2026-01-01T10:00:00Z");
  const renewed = new Date("2026-01-01T15:30:00Z");

  it("lasts one hour from the renewal, with the same token", () => {
    expect(signingLinkExpiresAt(created, renewed).toISOString()).toBe("2026-01-01T16:30:00.000Z");
    expect(isSigningLinkExpired(created, new Date("2026-01-01T16:29:59.999Z"), renewed)).toBe(false);
    expect(isSigningLinkExpired(created, new Date("2026-01-01T16:30:00.000Z"), renewed)).toBe(true);
  });

  it("ignores a missing renewal", () => {
    expect(signingLinkExpiresAt(created, null).toISOString()).toBe("2026-01-01T11:00:00.000Z");
    expect(isSigningLinkExpired(created, new Date("2026-01-01T11:00:00Z"), undefined)).toBe(true);
  });

  it("accepts ISO strings for the renewal", () => {
    expect(signingLinkExpiresAt("2026-01-01T10:00:00Z", "2026-01-01T15:30:00Z").toISOString()).toBe("2026-01-01T16:30:00.000Z");
  });
});

describe("canRenewSigningLink", () => {
  const createdAt = new Date("2026-01-01T10:00:00Z");
  const later = new Date("2026-01-01T12:00:00Z");

  it("renews an unsigned link that is past its hour", () => {
    expect(canRenewSigningLink({ signedAt: null, createdAt, linkRenewedAt: null }, later)).toBe(true);
  });

  it("does not renew a link that still works", () => {
    expect(canRenewSigningLink({ signedAt: null, createdAt, linkRenewedAt: null }, new Date("2026-01-01T10:30:00Z"))).toBe(false);
    expect(canRenewSigningLink({ signedAt: null, createdAt, linkRenewedAt: new Date("2026-01-01T11:45:00Z") }, later)).toBe(false);
  });

  it("never renews a signed link", () => {
    expect(canRenewSigningLink({ signedAt: new Date("2026-01-01T10:10:00Z"), createdAt, linkRenewedAt: null }, later)).toBe(false);
  });
});
