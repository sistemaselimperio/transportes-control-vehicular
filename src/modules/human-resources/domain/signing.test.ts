import { describe, expect, it } from "vitest";
import { MAX_SIGNATURE_CHARS, buildSigningView, parseSignature, parseSigningToken } from "./signing";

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
  const base = { employeeName: "Luis Pineda", signedAt: null, firma: null };

  it("returns null for a kind that cannot be signed", () => {
    expect(buildSigningView({ ...base, kind: "nomina", data: { input: {} } }, null)).toBeNull();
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
      logoUrl: "data:image/png;base64,AAAA",
    });
  });

  it("marks a signed document and keeps its signature", () => {
    const view = buildSigningView({ ...base, kind: "dotacion", data: { input: {} }, signedAt: new Date("2026-01-01"), firma: PNG }, null);
    expect(view?.signed).toBe(true);
    expect(view?.firma).toBe(PNG);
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
