import { describe, expect, it } from "vitest";
import { HumanResourcesError } from "./employee";
import { holidayYearsMissing, parseNagerHolidays } from "./holidays";

describe("parseNagerHolidays", () => {
  const payload = [
    { date: "2026-01-01", localName: "Año Nuevo", name: "New Year's Day", countryCode: "CO", fixed: false },
    { date: "2026-01-12", localName: "Día de los Reyes Magos", name: "Epiphany" },
    { date: "2026-08-07", name: "Battle of Boyacá" },
  ];

  it("maps the rows to holidays of the year, preferring the local name", () => {
    expect(parseNagerHolidays(payload, 2026)).toEqual([
      { date: "2026-01-01", name: "Año Nuevo", year: 2026, source: "api" },
      { date: "2026-01-12", name: "Día de los Reyes Magos", year: 2026, source: "api" },
      { date: "2026-08-07", name: "Battle of Boyacá", year: 2026, source: "api" },
    ]);
  });

  it("falls back to a generic name when the row has none", () => {
    expect(parseNagerHolidays([{ date: "2026-05-01" }], 2026)[0].name).toBe("Festivo");
  });

  it("drops rows without a valid date or of another year", () => {
    const rows = parseNagerHolidays([{ date: "2026-01-01", localName: "A" }, { date: "nope", localName: "B" }, { localName: "C" }, { date: "2027-01-01", localName: "D" }], 2026);
    expect(rows.map((r) => r.name)).toEqual(["A"]);
  });

  it("refuses a payload that is not a list or has no usable holiday: nothing is invented", () => {
    expect(() => parseNagerHolidays({ error: "x" }, 2026)).toThrow(HumanResourcesError);
    expect(() => parseNagerHolidays([], 2026)).toThrow(HumanResourcesError);
    expect(() => parseNagerHolidays([{ date: "2027-01-01" }], 2026)).toThrow(HumanResourcesError);
  });
});

describe("holidayYearsMissing", () => {
  it("asks for the current and next year when none is stored", () => {
    expect(holidayYearsMissing([], "2026-12-12")).toEqual([2026, 2027]);
  });

  it("does not ask for a year that has holidays", () => {
    expect(holidayYearsMissing([{ year: 2026 }, { year: 2026 }], "2026-12-12")).toEqual([2027]);
    expect(holidayYearsMissing([{ year: 2026 }, { year: 2027 }], "2026-12-12")).toEqual([]);
  });
});
