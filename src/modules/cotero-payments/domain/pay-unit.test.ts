import { describe, expect, it } from "vitest";
import { formatBags, formatQuantities, formatTons, isPayUnit, isReceiptPayUnit, receiptQuantity, RECEIPT_PAY_UNIT_LABELS } from "./pay-unit";

describe("isPayUnit", () => {
  it("accepts only ton and bag", () => {
    expect(isPayUnit("ton")).toBe(true);
    expect(isPayUnit("bag")).toBe(true);
    expect(isPayUnit("kg")).toBe(false);
  });

  it("never accepts fixed: it is a receipt unit, not a cotero one", () => {
    expect(isPayUnit("fixed")).toBe(false);
  });
});

describe("isReceiptPayUnit", () => {
  it("accepts ton, bag and fixed", () => {
    expect(isReceiptPayUnit("ton")).toBe(true);
    expect(isReceiptPayUnit("bag")).toBe(true);
    expect(isReceiptPayUnit("fixed")).toBe(true);
    expect(isReceiptPayUnit("kg")).toBe(false);
  });

  it("labels the fixed value", () => {
    expect(RECEIPT_PAY_UNIT_LABELS.fixed).toBe("Valor fijo");
    expect(RECEIPT_PAY_UNIT_LABELS.ton).toBe("Toneladas");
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

  it("counts the fixed-value receipts apart, never as a quantity", () => {
    expect(formatQuantities({ tons: 480.2, bags: 0, fixed: 2 })).toBe("480,2 t · 2 de valor fijo");
    expect(formatQuantities({ tons: 0, bags: 0, fixed: 1 })).toBe("1 de valor fijo");
    expect(formatQuantities({ tons: 0, bags: 0, fixed: 0 })).toBe("0 t");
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

  it("is the fixed value label for a fixed receipt, with no quantity", () => {
    expect(receiptQuantity({ payUnit: "fixed", tons: null, bags: null })).toEqual({ main: "Valor fijo", extra: null });
  });
});
