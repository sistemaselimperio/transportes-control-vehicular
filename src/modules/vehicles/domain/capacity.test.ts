import { describe, expect, it } from "vitest";
import {
  assertCapacityTons,
  CAPACITY_ERROR,
  classNeedsCapacity,
  capacityInputText,
  formatCapacityTons,
  parseCapacityTons,
  parseLegacyCapacityTons,
  resolveCapacityEdit,
} from "./capacity";
import { RuleError } from "./vehicle-rules";

describe("parseCapacityTons", () => {
  it.each([
    ["34", 34],
    ["8.5", 8.5],
    ["8,5", 8.5],
    ["34 t", 34],
    ["34t", 34],
    ["34 ton", 34],
    ["34 TONS", 34],
    ["  12,25 Toneladas ", 12.25],
    ["1 tonelada", 1],
    ["8.555", 8.56],
  ])("reads %j as %d tons", (raw, tons) => {
    expect(parseCapacityTons(raw)).toBe(tons);
  });

  it.each(["", "  ", "abc", "0", "0,00", "-3", "34 pasajeros", "34 kg", "1.000.000", "9999999", "t"])(
    "rejects %j",
    (raw) => {
      expect(parseCapacityTons(raw)).toBeNull();
    },
  );
});

describe("parseLegacyCapacityTons", () => {
  it.each([
    ["34 t", 34],
    ["34t", 34],
    ["8,5 ton", 8.5],
    ["10 Tons", 10],
    ["12 TONELADAS", 12],
    ["1 tonelada", 1],
  ])("converts %j with an explicit ton unit", (raw, tons) => {
    expect(parseLegacyCapacityTons(raw)).toBe(tons);
  });

  it.each([
    ["15000 KILO", 15],
    ["8000 kilos", 8],
    ["3975 kg", 3.98],
    ["12000 KGS", 12],
    ["2500 kilogramos", 2.5],
  ])("converts %j from kilos to tons", (raw, tons) => {
    expect(parseLegacyCapacityTons(raw)).toBe(tons);
  });

  it.each([
    ["35000", 35],
    ["7990", 7.99],
    ["100", 0.1],
    [14000, 14],
  ] as const)("reads the bare number %j as kilos", (raw, tons) => {
    expect(parseLegacyCapacityTons(raw)).toBe(tons);
  });

  it.each(["2", 2, "34", 99, "8.5", "40 pasajeros", "5 personas", "ESTACAS", "", "abc", "0 t", "0 kg"])("drops %j", (raw) => {
    expect(parseLegacyCapacityTons(raw)).toBeNull();
  });
});

describe("formatCapacityTons", () => {
  it("shows tons with a comma for decimals", () => {
    expect(formatCapacityTons(34)).toBe("34 t");
    expect(formatCapacityTons(8.5)).toBe("8,5 t");
  });
});

describe("assertCapacityTons", () => {
  it("accepts null and a positive number", () => {
    expect(() => assertCapacityTons(null)).not.toThrow();
    expect(() => assertCapacityTons(8.5)).not.toThrow();
  });

  it("rejects zero, negatives and values the column cannot hold", () => {
    for (const bad of [0, -1, Number.NaN, 1_000_000]) {
      expect(() => assertCapacityTons(bad)).toThrow(RuleError);
    }
  });
});

describe("resolveCapacityEdit", () => {
  it("saves a changed value, parsing the typed text", () => {
    expect(resolveCapacityEdit("34", null)).toEqual({ kind: "save", value: 34 });
    expect(resolveCapacityEdit("8,5", 34)).toEqual({ kind: "save", value: 8.5 });
    expect(resolveCapacityEdit(" 34 t ", null)).toEqual({ kind: "save", value: 34 });
  });

  it("does nothing when the value did not change", () => {
    expect(resolveCapacityEdit("34", 34)).toEqual({ kind: "unchanged" });
    expect(resolveCapacityEdit("8,5 t", 8.5)).toEqual({ kind: "unchanged" });
    expect(resolveCapacityEdit("", null)).toEqual({ kind: "unchanged" });
    expect(resolveCapacityEdit("  ", null)).toEqual({ kind: "unchanged" });
  });

  it("clears the capacity when the text is blank", () => {
    expect(resolveCapacityEdit("", 34)).toEqual({ kind: "save", value: null });
  });

  it("rejects text that is not a positive number of tons", () => {
    for (const raw of ["abc", "0", "-3", "1.000.000"]) {
      expect(resolveCapacityEdit(raw, null)).toEqual({ kind: "invalid", error: CAPACITY_ERROR });
    }
  });
});

describe("capacityInputText", () => {
  it("shows tons with a decimal comma and blank when unknown", () => {
    expect(capacityInputText(null)).toBe("");
    expect(capacityInputText(34)).toBe("34");
    expect(capacityInputText(8.5)).toBe("8,5");
  });
});

describe("classNeedsCapacity", () => {
  it("is true only for cargo classes", () => {
    for (const c of ["Camión", "Tractocamión", "Remolque", "Turbo"]) expect(classNeedsCapacity(c)).toBe(true);
    for (const c of ["Camioneta", "Campero", "Automóvil", "Motocicleta", "Motocarro", "Tractor"]) {
      expect(classNeedsCapacity(c)).toBe(false);
    }
  });
});
