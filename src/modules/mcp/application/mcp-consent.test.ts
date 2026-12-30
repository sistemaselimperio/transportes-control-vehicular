import { describe, expect, it } from "vitest";
import { mcpUser } from "./fake-repository";
import { consentSummary, joinSpanish } from "./mcp-consent";

describe("consentSummary", () => {
  it("names only the areas the user can read", () => {
    const summary = consentSummary(mcpUser({ humanResources: true }));
    expect(summary.reads).toEqual(["recursos humanos (datos básicos)"]);
    expect(summary.writes).toEqual([]);
  });

  it("names each area once, however many tools it has", () => {
    const summary = consentSummary(mcpUser({ admin: true, dailyCash: true, coteros: true }));
    expect(summary.reads).toEqual(["enturnamientos", "caja diaria", "resumen del día", "pagos a coteros"]);
  });

  it("lists no changes when the app did not ask to write", () => {
    expect(consentSummary(mcpUser({ admin: true })).writes).toEqual([]);
  });

  it("lists the turn changes a turns admin can make when the app asks to write", () => {
    expect(consentSummary(mcpUser({ admin: true, write: true })).writes).toEqual([
      "asignar o quitar vehículos",
      "marcar salidas y llegadas",
      "marcar no cumplidos",
      "cancelar solicitudes o paradas",
      "cambiar fechas",
      "abrir o cerrar la recepción de pedidos",
    ]);
  });

  it("lists only cancelling for an enturnadora", () => {
    expect(consentSummary(mcpUser({ enturn: true, write: true })).writes).toEqual(["cancelar solicitudes o paradas"]);
  });

  it("lists nothing for a user without any area", () => {
    expect(consentSummary(mcpUser({ write: true }))).toEqual({ reads: [], writes: [] });
  });
});

describe("joinSpanish", () => {
  it("joins with commas and a final y", () => {
    expect(joinSpanish(["a"])).toBe("a");
    expect(joinSpanish(["a", "b"])).toBe("a y b");
    expect(joinSpanish(["a", "b", "c"])).toBe("a, b y c");
  });
});
