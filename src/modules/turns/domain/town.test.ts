import { describe, expect, it } from "vitest";
import { townIn } from "./town";

describe("townIn", () => {
  it("finds the town of a company point label", () => {
    expect(townIn("CUB — Cucaita")).toBe("Cucaita");
    expect(townIn("TF3 — Sutamarchán")).toBe("Sutamarchán");
    expect(townIn("NVL — Villa de Leyva")?.toLowerCase()).toBe("villa de leyva");
  });

  it("ignores case and accents", () => {
    expect(townIn("GUASCA")).toBe("Guasca");
    expect(townIn("vereda firita, raquira")).toBe("Ráquira");
  });

  it("takes the last town named, skipping the department when a town is there", () => {
    expect(townIn("Vereda Resguardo, Saboyá, Boyacá")).toBe("Saboyá");
    expect(townIn("Km 3 vía Simijaca, Caldas, Boyacá")).toBe("Caldas");
    expect(townIn("Vereda Sucre, Ubaté, Cundinamarca")).toBe("Ubaté");
  });

  it("matches whole words only", () => {
    expect(townIn("Calle Pescadero 4")).toBeNull();
  });

  it("is null when no town of Boyacá, Cundinamarca or Santander is named", () => {
    expect(townIn("CR 7 14B 05")).toBeNull();
    expect(townIn("")).toBeNull();
    expect(townIn("Leticia")).toBeNull();
  });
});
