import { describe, expect, it } from "vitest";
import {
  distinctAddresses,
  formatDuration,
  kgToTons,
  normalizeAddress,
  normalizeRemissionNumber,
  parseWeightKg,
  tonsToKg,
} from "./remission";

describe("normalizeRemissionNumber", () => {
  it("joins the series and the number with a dash, uppercase", () => {
    expect(normalizeRemissionNumber("CEM - 320")).toBe("CEM-320");
    expect(normalizeRemissionNumber("RM3 - 38704")).toBe("RM3-38704");
    expect(normalizeRemissionNumber("  rm3-38704 ")).toBe("RM3-38704");
    expect(normalizeRemissionNumber("cem 320")).toBe("CEM-320");
  });
  it("treats the same remission written differently as equal", () => {
    expect(normalizeRemissionNumber("CEM-320")).toBe(normalizeRemissionNumber("cem   -   320"));
  });
  it("keeps a bare number as it is", () => {
    expect(normalizeRemissionNumber("38704")).toBe("38704");
  });
  it("keeps the digits exactly as written", () => {
    expect(normalizeRemissionNumber("CEM 0320")).not.toBe(normalizeRemissionNumber("CEM 320"));
  });
  it("is null when there is nothing usable", () => {
    expect(normalizeRemissionNumber("")).toBeNull();
    expect(normalizeRemissionNumber("   ")).toBeNull();
    expect(normalizeRemissionNumber("---")).toBeNull();
    expect(normalizeRemissionNumber("x".repeat(41))).toBeNull();
  });
});

describe("parseWeightKg", () => {
  it("reads comma thousands and dot decimals, as the remissions print them", () => {
    expect(parseWeightKg("4,200.00")).toBe(4200);
    expect(parseWeightKg("5,000.00 kg")).toBe(5000);
    expect(parseWeightKg("12,500")).toBe(12500);
  });
  it("reads plain numbers", () => {
    expect(parseWeightKg("4200")).toBe(4200);
    expect(parseWeightKg("4200.5")).toBe(4200.5);
    expect(parseWeightKg(" 4200 ")).toBe(4200);
  });
  it("reads the Colombian way too (dot thousands, comma decimals)", () => {
    expect(parseWeightKg("4.200,50")).toBe(4200.5);
    expect(parseWeightKg("4.200")).toBe(4200);
    expect(parseWeightKg("4200,5")).toBe(4200.5);
  });
  it("is null for blanks, zero, negatives and junk", () => {
    for (const text of ["", "  ", "abc", "0", "-5", "1.2.3,4,5"]) expect(parseWeightKg(text)).toBeNull();
  });
  it("is null above the maximum of 100 tons", () => {
    expect(parseWeightKg("100,000")).toBe(100000);
    expect(parseWeightKg("100,001")).toBeNull();
  });
});

describe("kgToTons / tonsToKg", () => {
  it("converts with three decimals", () => {
    expect(kgToTons(4200)).toBe(4.2);
    expect(kgToTons(12500)).toBe(12.5);
    expect(kgToTons(4200.4)).toBe(4.2);
    expect(kgToTons(1)).toBe(0.001);
  });
  it("goes back to kilograms", () => {
    expect(tonsToKg(4.2)).toBe(4200);
    expect(tonsToKg(0.001)).toBe(1);
  });
});

describe("normalizeAddress", () => {
  it("lowercases, strips accents and collapses spaces", () => {
    expect(normalizeAddress("  Chiquinquirá   -  Boyacá ")).toBe("chiquinquira - boyaca");
    expect(normalizeAddress("CALLE 2N 6-25")).toBe("calle 2n 6-25");
  });
});

describe("distinctAddresses", () => {
  it("keeps the first spelling of each normalized address, in order", () => {
    expect(distinctAddresses(["Chiquinquirá", "chiquinquira ", "Tunja", "  ", "CHIQUINQUIRÁ"])).toEqual(["Chiquinquirá", "Tunja"]);
  });
});

describe("formatDuration", () => {
  it("writes minutes as hours and minutes", () => {
    expect(formatDuration(120)).toBe("2 h");
    expect(formatDuration(150)).toBe("2 h 30 min");
    expect(formatDuration(45)).toBe("45 min");
    expect(formatDuration(0)).toBe("0 min");
  });
});
