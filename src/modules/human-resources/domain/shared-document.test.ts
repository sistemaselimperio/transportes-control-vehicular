import { describe, expect, it } from "vitest";
import { isEditableShared, legacyKindOf, liquidationInputFromShared, signingPath, stripKind } from "./shared-document";

describe("signingPath", () => {
  it("is the public signing route of the legacy links", () => {
    expect(signingPath("2e60ce88-cc72-4152-be34-73f04a46d57b")).toBe("/firmar/2e60ce88-cc72-4152-be34-73f04a46d57b");
  });
});

describe("legacyKindOf", () => {
  it("prefers the __kind inside data, as the legacy app did", () => {
    expect(legacyKindOf({ __kind: "dotacion", input: {} }, "liquidacion")).toBe("dotacion");
  });
  it("uses the kind column when data carries none", () => {
    expect(legacyKindOf({ input: {} }, "descuento_vacaciones")).toBe("descuento_vacaciones");
  });
  it("defaults to a liquidation", () => {
    expect(legacyKindOf({ input: {} }, null)).toBe("liquidacion");
    expect(legacyKindOf({ __kind: 3 }, undefined)).toBe("liquidacion");
    expect(legacyKindOf(null, "")).toBe("liquidacion");
  });
});

describe("stripKind", () => {
  it("drops __kind and keeps the rest", () => {
    expect(stripKind({ __kind: "liquidacion", input: { a: 1 }, calc: { b: 2 } })).toEqual({ input: { a: 1 }, calc: { b: 2 } });
  });
  it("returns the same content when there is no __kind", () => {
    expect(stripKind({ input: 1 })).toEqual({ input: 1 });
  });
});

describe("isEditableShared", () => {
  it("only an unsigned liquidation can be edited", () => {
    expect(isEditableShared({ kind: "liquidacion", signedAt: null })).toBe(true);
    expect(isEditableShared({ kind: "liquidacion", signedAt: "2026-11-05T10:00:00Z" })).toBe(false);
    expect(isEditableShared({ kind: "dotacion", signedAt: null })).toBe(false);
  });
});

describe("liquidationInputFromShared", () => {
  it("fills the fields that links shared before they existed lack", () => {
    const input = liquidationInputFromShared({ input: { nombre: "Ana", salario: 1_000_000, dependencia: "X" } });
    expect(input).toMatchObject({
      nombre: "Ana",
      salario: 1_000_000,
      empresaId: null,
      divCesantias: 360,
      divIntereses: 360,
      divPrima: 360,
      divVacaciones: 720,
      tasaIntereses: 0.12,
      valorCesantias: null,
      observaciones: "",
    });
  });
  it("keeps what the link already had", () => {
    const input = liquidationInputFromShared({ input: { dependenciaKey: "eds", tasaIntereses: 0.1, valorCesantias: 5, divPrima: 365 } });
    expect(input).toMatchObject({ dependenciaKey: "eds", tasaIntereses: 0.1, valorCesantias: 5, divPrima: 365, divVacaciones: 720 });
  });
  it("keeps the old dependency key and the stored name of a link shared before companies were selected by id", () => {
    const input = liquidationInputFromShared({ input: { dependenciaKey: "fabian", dependencia: "Fabian Páez" } });
    expect(input).toMatchObject({ empresaId: null, dependenciaKey: "fabian", dependencia: "Fabian Páez" });
  });
  it("keeps the company id of a link shared with the selector", () => {
    const input = liquidationInputFromShared({ input: { empresaId: "c-tra", dependencia: "Transportes" } });
    expect(input.empresaId).toBe("c-tra");
    expect(input.dependenciaKey).toBeUndefined();
  });
  it("tolerates data without input", () => {
    expect(liquidationInputFromShared({}).empresaId).toBeNull();
  });
});
