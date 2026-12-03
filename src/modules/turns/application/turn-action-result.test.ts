import { describe, expect, it } from "vitest";
import { successResult } from "./turn-action-result";

describe("successResult", () => {
  it("returns the message alone when there are no warnings", () => {
    expect(successResult("Vehículo asignado.", [])).toEqual({ ok: true, message: "Vehículo asignado." });
  });

  it("carries the warnings as separate entries, not inside the message", () => {
    const result = successResult("Vehículo asignado.", ["Ocupado hasta 3:00 p. m.", "Capacidad menor a la carga."]);
    expect(result).toEqual({ ok: true, message: "Vehículo asignado.", warnings: ["Ocupado hasta 3:00 p. m.", "Capacidad menor a la carga."] });
  });
});
