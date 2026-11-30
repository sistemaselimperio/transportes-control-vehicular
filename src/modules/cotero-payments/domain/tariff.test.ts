import { describe, expect, it } from "vitest";
import { AMOUNT_TOLERANCE_PESOS, expectedAmount, hasAmountMismatch, receiptFigures, tariffInForce } from "./tariff";

const TARIFFS = [
  { validFrom: "2026-01-01", pricePerTon: 9800 },
  { validFrom: "2026-07-01", pricePerTon: 10500 },
  { validFrom: "2026-04-01", pricePerTon: 10000 },
];

const BAG_TARIFFS = [
  { validFrom: "2026-01-01", pricePerBag: 400 },
  { validFrom: "2026-06-01", pricePerBag: 450 },
];

const ALL = { perTon: TARIFFS, perBag: BAG_TARIFFS };

describe("tariffInForce", () => {
  it("is the latest tariff that started on or before the date", () => {
    expect(tariffInForce(TARIFFS, "2026-03-31")?.pricePerTon).toBe(9800);
    expect(tariffInForce(TARIFFS, "2026-04-01")?.pricePerTon).toBe(10000);
    expect(tariffInForce(TARIFFS, "2026-06-30")?.pricePerTon).toBe(10000);
    expect(tariffInForce(TARIFFS, "2026-07-01")?.pricePerTon).toBe(10500);
    expect(tariffInForce(TARIFFS, "2030-01-01")?.pricePerTon).toBe(10500);
  });

  it("is null before the first tariff and without tariffs", () => {
    expect(tariffInForce(TARIFFS, "2025-12-31")).toBeNull();
    expect(tariffInForce([], "2026-01-01")).toBeNull();
  });

  it("works for the per-bag history too", () => {
    expect(tariffInForce(BAG_TARIFFS, "2026-05-31")?.pricePerBag).toBe(400);
    expect(tariffInForce(BAG_TARIFFS, "2026-06-01")?.pricePerBag).toBe(450);
  });

  it("does not depend on the order of the list", () => {
    expect(tariffInForce([...TARIFFS].reverse(), "2026-05-01")?.pricePerTon).toBe(10000);
  });
});

describe("expectedAmount", () => {
  it("is the tons times the price, in whole pesos", () => {
    expect(expectedAmount(33.213, 9800)).toBe(325487);
    expect(expectedAmount(12.88, 9800)).toBe(126224);
    expect(expectedAmount(10, 9800)).toBe(98000);
    expect(expectedAmount(153.5, 350)).toBe(53725);
  });
});

describe("expectedAmount for bags", () => {
  it("is the quantity times the price", () => {
    expect(expectedAmount(350, 400)).toBe(140000);
  });
});

describe("hasAmountMismatch", () => {
  it("accepts rounding differences", () => {
    expect(hasAmountMismatch(325498, 325487)).toBe(false);
    expect(hasAmountMismatch(126224, 126224)).toBe(false);
  });

  it("tolerates up to $1.000 or 1% of the expected amount, whichever is larger", () => {
    expect(hasAmountMismatch(100000 + AMOUNT_TOLERANCE_PESOS, 100000)).toBe(false);
    expect(hasAmountMismatch(100000 + AMOUNT_TOLERANCE_PESOS + 1, 100000)).toBe(true);
    // 1% of 500.000 is 5.000, larger than the flat tolerance.
    expect(hasAmountMismatch(505000, 500000)).toBe(false);
    expect(hasAmountMismatch(505001, 500000)).toBe(true);
  });

  it("flags a lower amount just like a higher one", () => {
    expect(hasAmountMismatch(90000, 100000)).toBe(true);
  });
});

describe("receiptFigures", () => {
  const ton = (over: { date?: string; tons?: number | null; amount?: number } = {}) => ({
    date: "2026-05-02",
    payUnit: "ton" as const,
    tons: 33.213 as number | null,
    bags: null,
    amount: 325498,
    ...over,
  });
  const bag = (over: { date?: string; bags?: number | null; tons?: number | null; amount?: number } = {}) => ({
    date: "2026-07-02",
    payUnit: "bag" as const,
    tons: null as number | null,
    bags: 350 as number | null,
    amount: 157500,
    ...over,
  });

  it("snapshots the per-ton tariff of the receipt date and flags a mismatch", () => {
    expect(receiptFigures(ton(), ALL)).toEqual({ tariffPerTon: 10000, tariffPerBag: null, expectedAmount: 332130, amountMismatch: true });
    expect(receiptFigures(ton({ date: "2026-02-02" }), ALL)).toEqual({
      tariffPerTon: 9800,
      tariffPerBag: null,
      expectedAmount: 325487,
      amountMismatch: false,
    });
  });

  it("has no expectation, and no mismatch, without a tariff in force", () => {
    expect(receiptFigures(ton({ date: "2025-01-01", tons: 10, amount: 1 }), ALL)).toEqual({
      tariffPerTon: null,
      tariffPerBag: null,
      expectedAmount: null,
      amountMismatch: false,
    });
  });

  it("prices a bag receipt with the per-bag tariff of its date, never the per-ton one", () => {
    expect(receiptFigures(bag(), ALL)).toEqual({ tariffPerTon: null, tariffPerBag: 450, expectedAmount: 157500, amountMismatch: false });
    expect(receiptFigures(bag({ date: "2026-03-01" }), ALL)).toEqual({
      tariffPerTon: null,
      tariffPerBag: 400,
      expectedAmount: 140000,
      amountMismatch: true,
    });
  });

  it("does not derive the expectation of a bag receipt from its tons", () => {
    const figures = receiptFigures(bag({ tons: 17.5 }), { perTon: TARIFFS, perBag: [] });
    expect(figures).toEqual({ tariffPerTon: null, tariffPerBag: null, expectedAmount: null, amountMismatch: false });
  });

  it("has no tariff, expectation or mismatch for a fixed-value receipt, whatever tariffs exist", () => {
    const fixed = { date: "2026-11-11", payUnit: "fixed" as const, tons: null, bags: null, amount: 250000 };
    expect(receiptFigures(fixed, ALL)).toEqual({ tariffPerTon: null, tariffPerBag: null, expectedAmount: null, amountMismatch: false });
  });

  it("has no expectation while the quantity of its unit is missing", () => {
    expect(receiptFigures(bag({ bags: null }), ALL).expectedAmount).toBeNull();
    expect(receiptFigures(ton({ tons: null }), ALL).expectedAmount).toBeNull();
  });
});
