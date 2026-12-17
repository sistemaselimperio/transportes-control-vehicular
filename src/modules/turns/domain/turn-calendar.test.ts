import { describe, expect, it } from "vitest";
import { addDays, earlyWindowRunsToday, isSunday, nextWorkingDay, previousWorkingDay } from "./turn-calendar";

// 2026-12-11 is a Friday, 12-12 a Saturday, 12-13 a Sunday and 12-14 a Monday.
describe("addDays", () => {
  it("moves across month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("isSunday", () => {
  it("is true only for Sundays", () => {
    expect(isSunday("2026-12-13")).toBe(true);
    expect(isSunday("2026-12-12")).toBe(false);
    expect(isSunday("2026-12-14")).toBe(false);
  });
});

describe("nextWorkingDay", () => {
  it("is the next day from Monday to Friday", () => {
    expect(nextWorkingDay("2026-12-10")).toBe("2026-12-11");
    expect(nextWorkingDay("2026-12-11")).toBe("2026-12-12");
  });
  it("skips Sunday: Saturday is followed by Monday", () => {
    expect(nextWorkingDay("2026-12-12")).toBe("2026-12-14");
  });
  it("from a Sunday it is Monday", () => {
    expect(nextWorkingDay("2026-12-13")).toBe("2026-12-14");
  });
});

describe("previousWorkingDay", () => {
  it("is the day before from Tuesday to Saturday", () => {
    expect(previousWorkingDay("2026-12-15")).toBe("2026-12-14");
    expect(previousWorkingDay("2026-12-12")).toBe("2026-12-11");
  });
  it("skips Sunday: Monday is preceded by Saturday", () => {
    expect(previousWorkingDay("2026-12-14")).toBe("2026-12-12");
  });
});

describe("earlyWindowRunsToday", () => {
  it("is true on every working day: the next jornada's early window is today", () => {
    expect(earlyWindowRunsToday("2026-12-11")).toBe(true);
    expect(earlyWindowRunsToday("2026-12-12")).toBe(true);
    expect(earlyWindowRunsToday("2026-12-14")).toBe(true);
  });
  it("is false on a Sunday: Monday's early window falls on Saturday", () => {
    expect(earlyWindowRunsToday("2026-12-13")).toBe(false);
  });
});
