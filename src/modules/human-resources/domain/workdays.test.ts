import { describe, expect, it } from "vitest";
import { isSunday, isWorkingDay, workingDaysInclusive, workingOverlapDays } from "./workdays";

// Colombian public holidays of August 2026 (Batalla de Boyacá and the moved Asunción).
const AUGUST_2026 = new Set(["2026-08-07", "2026-08-17"]);
const NONE = new Set<string>();

describe("isSunday", () => {
  it("is true only for Sundays", () => {
    expect(isSunday("2026-08-02")).toBe(true);
    expect(isSunday("2026-08-03")).toBe(false);
    expect(isSunday("2026-08-01")).toBe(false); // Saturday
  });
});

describe("isWorkingDay", () => {
  it("counts Saturdays as working days", () => {
    expect(isWorkingDay("2026-08-01", AUGUST_2026)).toBe(true);
  });
  it("excludes Sundays and holidays", () => {
    expect(isWorkingDay("2026-08-02", AUGUST_2026)).toBe(false);
    expect(isWorkingDay("2026-08-07", AUGUST_2026)).toBe(false);
  });
});

describe("workingDaysInclusive", () => {
  it("counts a Monday to Wednesday incapacity as 3 days", () => {
    expect(workingDaysInclusive("2026-08-03", "2026-08-05", AUGUST_2026)).toBe(3);
  });

  it("skips Sundays and holidays in the first half of August 2026", () => {
    // 15 calendar days - Sundays 2 and 9 - Friday 7 holiday.
    expect(workingDaysInclusive("2026-08-01", "2026-08-15", AUGUST_2026)).toBe(12);
  });

  it("has no memory of other holidays: they come from the argument", () => {
    expect(workingDaysInclusive("2026-08-01", "2026-08-15", NONE)).toBe(13);
  });

  it("counts a single working day as 1 and a single Sunday as 0", () => {
    expect(workingDaysInclusive("2026-08-03", "2026-08-03", NONE)).toBe(1);
    expect(workingDaysInclusive("2026-08-02", "2026-08-02", NONE)).toBe(0);
  });

  it("is 0 for an empty or reversed range", () => {
    expect(workingDaysInclusive("2026-08-05", "2026-08-03", NONE)).toBe(0);
    expect(workingDaysInclusive("", "2026-08-03", NONE)).toBe(0);
  });

  it("crosses month and year boundaries", () => {
    // Dec 29 2026 (Tue) .. Jan 2 2027 (Sat); Jan 1 is a holiday.
    expect(workingDaysInclusive("2026-12-29", "2027-01-02", new Set(["2027-01-01"]))).toBe(4);
  });
});

describe("workingOverlapDays", () => {
  it("counts the working days shared by two ranges", () => {
    // Vacation Aug 10-21 against the first half of August: Aug 10-15 (Mon-Sat).
    expect(workingOverlapDays("2026-08-10", "2026-08-21", "2026-08-01", "2026-08-15", AUGUST_2026)).toBe(6);
  });

  it("is 0 when the ranges do not touch", () => {
    expect(workingOverlapDays("2026-09-01", "2026-09-05", "2026-08-01", "2026-08-15", AUGUST_2026)).toBe(0);
  });
});
