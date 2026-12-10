import { describe, expect, it } from "vitest";
import { formatSheetDay, settlementSheetLines, sheetQuantityTotals } from "./sheet-format";

describe("formatSheetDay", () => {
  it("writes the day and the month in capitals", () => {
    expect(formatSheetDay("2026-11-11")).toBe("11 DE NOVIEMBRE");
    expect(formatSheetDay("2026-03-01")).toBe("1 DE MARZO");
    expect(formatSheetDay("2026-09-30")).toBe("30 DE SEPTIEMBRE");
  });
});

describe("settlementSheetLines", () => {
  const ton = { payUnit: "ton" as const, bags: null, tariffPerBag: null, vehiclePlate: "TQK123" };
  const receipts = [
    { ...ton, date: "2026-11-11", tons: 33.213, tariffPerTon: 9800, amount: 325498 },
    { ...ton, date: "2026-11-12", tons: 12.88, tariffPerTon: null, amount: 126224 },
  ];

  it("makes one line per receipt with its plate and the written amount as its total", () => {
    const lines = settlementSheetLines(receipts);
    expect(lines).toEqual([
      { day: "11 DE NOVIEMBRE", plate: "TQK-123", unit: "ton", quantity: 33.213, unitPrice: 9800, total: 325498 },
      { day: "12 DE NOVIEMBRE", plate: "TQK-123", unit: "ton", quantity: 12.88, unitPrice: 9800, total: 126224 },
    ]);
  });

  it("derives the unit price from the amount when no tariff was in force", () => {
    expect(settlementSheetLines([{ ...ton, date: "2025-01-01", tons: 10, tariffPerTon: null, amount: 100000 }])[0].unitPrice).toBe(10000);
  });

  it("makes a line of bags with the per-bag price, and a mixed settlement keeps each unit", () => {
    const lines = settlementSheetLines([
      ...receipts,
      { date: "2026-11-13", vehiclePlate: "R21396", payUnit: "bag", tons: null, bags: 350, tariffPerTon: null, tariffPerBag: 450, amount: 157500 },
      { date: "2026-11-14", vehiclePlate: "", payUnit: "bag", tons: 17.5, bags: 200, tariffPerTon: null, tariffPerBag: null, amount: 90000 },
    ]);
    expect(lines[2]).toEqual({ day: "13 DE NOVIEMBRE", plate: "R-21396", unit: "bag", quantity: 350, unitPrice: 450, total: 157500 });
    expect(lines[3]).toEqual({ day: "14 DE NOVIEMBRE", plate: "", unit: "bag", quantity: 200, unitPrice: 450, total: 90000 });
  });

  it("makes a fixed-value line with no quantity or unit price, and counts it apart in the totals", () => {
    const lines = settlementSheetLines([
      ...receipts,
      { date: "2026-11-13", vehiclePlate: "TQK123", payUnit: "fixed", tons: null, bags: null, tariffPerTon: null, tariffPerBag: null, amount: 250000 },
    ]);
    expect(lines[2]).toEqual({ day: "13 DE NOVIEMBRE", plate: "TQK-123", unit: "fixed", quantity: null, unitPrice: null, total: 250000 });
    expect(sheetQuantityTotals(lines)).toEqual({ tons: 46.093, bags: 0, fixed: 1 });
  });

  it("totals tons and bags apart", () => {
    const lines = settlementSheetLines([
      ...receipts,
      { date: "2026-11-13", vehiclePlate: "R21396", payUnit: "bag", tons: null, bags: 350, tariffPerTon: null, tariffPerBag: 450, amount: 157500 },
    ]);
    expect(sheetQuantityTotals(lines)).toEqual({ tons: 46.093, bags: 350, fixed: 0 });
    const halves = [{ ...lines[0], unit: "bag" as const, quantity: 153.5 }, { ...lines[0], unit: "bag" as const, quantity: 0.1 }, { ...lines[0], unit: "bag" as const, quantity: 0.2 }];
    expect(sheetQuantityTotals(halves).bags).toBe(153.8);
  });
});
