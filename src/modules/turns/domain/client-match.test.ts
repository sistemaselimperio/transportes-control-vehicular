import { describe, expect, it } from "vitest";
import { matchClientByName } from "./client-match";

const clients = [
  { id: 1, name: "Agropecuaria El Rosal" },
  { id: 2, name: "Distribuciones Ñandú" },
  { id: 3, name: "Lácteos del Norte" },
  { id: 4, name: "Lácteos del Sur" },
  { id: 5, name: "Ana" },
];

describe("matchClientByName", () => {
  it("matches the exact name ignoring case, accents, spaces and punctuation", () => {
    expect(matchClientByName("AGROPECUARIA  EL ROSAL", clients)).toBe(1);
    expect(matchClientByName("distribuciones nandu", clients)).toBe(2);
    expect(matchClientByName("Lacteos del Norte.", clients)).toBe(3);
  });
  it("matches when the printed name carries a company suffix the catalog does not", () => {
    expect(matchClientByName("AGROPECUARIA EL ROSAL S.A.S.", clients)).toBe(1);
  });
  it("matches when the catalog name is the longer one and only one client contains the printed text", () => {
    expect(matchClientByName("Distribuciones", clients)).toBe(2);
  });
  it("prefers the exact match over a partial one", () => {
    const list = [
      { id: 1, name: "Lácteos del Norte" },
      { id: 2, name: "Lácteos del Norte y Cía" },
    ];
    expect(matchClientByName("Lácteos del Norte", list)).toBe(1);
  });
  it("does not guess when several clients fit", () => {
    expect(matchClientByName("Lácteos del", clients)).toBeNull();
  });
  it("does not match short fragments, blank or unknown names", () => {
    expect(matchClientByName("Ana María Pérez", clients)).toBeNull();
    expect(matchClientByName("An", clients)).toBeNull();
    expect(matchClientByName("   ", clients)).toBeNull();
    expect(matchClientByName(null, clients)).toBeNull();
    expect(matchClientByName("Otra empresa", clients)).toBeNull();
    expect(matchClientByName("Agropecuaria El Rosal", [])).toBeNull();
  });
});
