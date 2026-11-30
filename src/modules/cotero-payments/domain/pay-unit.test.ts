import { describe, expect, it } from "vitest";
import { formatBags, formatQuantities, formatTons, isPayUnit, receiptQuantity } from "./pay-unit";

describe("isPayUnit", () => {
  it("accepts only ton and bag", () => {
    expect(isPayUnit("ton")).toBe(true);
    expect(isPayUnit("bag")).toBe(true);
    expect(isPayUnit("kg")).toBe(false);
  });
});

describe("formatTons / formatBags", () => {
  it("writes tons with a decimal comma and up to three decimals", () => {
    expect(formatTons(33.213)).toBe("33,213 t");
    expect(formatTons(12.8)).toBe("12,8 t");
    expect(formatTons(1234.5)).toBe("1.234,5 t");
  });

  it("writes whole bags with dot grouping and the right plural", () => {
    expect(formatBags(350)).toBe("350 bultos");
    expect(formatBags(1250)).toBe("1.250 bultos");
    expect(formatBags(1)).toBe("1 bulto");
  });

  it("writes half bags with a decimal comma and no trailing ,0", () => {
    expect(formatBags(153.5)).toBe("153,5 bultos");
    expect(formatBags(1250.5)).toBe("1.250,5 bultos");
    expect(formatBags(190)).toBe("190 bultos");
    expect(formatBags(0.5)).toBe("0,5 bultos");
  });
});

describe("formatQuantities", () => {
  it("writes tons and bags apart and omits a zero part", () => {
    expect(formatQuantities({ tons: 480.2, bags: 1250 })).toBe("480,2 t · 1.250 bultos");
    expect(formatQuantities({ tons: 480.2, bags: 0 })).toBe("480,2 t");
    expect(formatQuantities({ tons: 0, bags: 1250 })).toBe("1.250 bultos");
  });

  it("is zero tons when there is nothing", () => {
    expect(formatQuantities({ tons: 0, bags: 0 })).toBe("0 t");
  });
});

describe("receiptQuantity", () => {
  it("is the tons of a ton receipt", () => {
    expect(receiptQuantity({ payUnit: "ton", tons: 33.213, bags: null })).toEqual({ main: "33,213 t", extra: null });
  });

  it("is the bags of a bag receipt, with its tons as extra when it has them", () => {
    expect(receiptQuantity({ payUnit: "bag", tons: null, bags: 350 })).toEqual({ main: "350 bultos", extra: null });
    expect(receiptQuantity({ payUnit: "bag", tons: 17.5, bags: 350 })).toEqual({ main: "350 bultos", extra: "17,5 t" });
  });
});
