import { describe, expect, it } from "vitest";
import { addDays, bookingDateProblem, earlyWindowRunsToday, isBookableDate, isFreeBookingDate, isSunday, nextWorkingDay, previousWorkingDay } from "./turn-calendar";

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

// Friday 2026-12-11: the next working day is Saturday 12-12, so the free-booking range starts on Monday 12-14 (Sunday skipped).
describe("isBookableDate", () => {
  const TODAY = "2026-12-11";
  it("accepts today and every working day up to 30 days ahead", () => {
    expect(isBookableDate(TODAY, TODAY)).toBe(true);
    expect(isBookableDate("2026-12-12", TODAY)).toBe(true);
    expect(isBookableDate("2027-01-09", TODAY)).toBe(true); // +29, Saturday
    expect(isBookableDate("2027-01-10", TODAY)).toBe(false); // +30 is a Sunday
  });
  it("accepts exactly today + 30 when it is a working day and refuses +31", () => {
    // From Wednesday 2026-12-09: +30 is Friday 2027-01-08, +31 Saturday 2027-01-09.
    expect(isBookableDate("2027-01-08", "2026-12-09")).toBe(true);
    expect(isBookableDate("2027-01-09", "2026-12-09")).toBe(false);
  });
  it("refuses the past and Sundays", () => {
    expect(isBookableDate("2026-12-10", TODAY)).toBe(false);
    expect(isBookableDate("2026-12-13", TODAY)).toBe(false);
  });
  it("refuses today when today is a Sunday", () => {
    expect(isBookableDate("2026-12-13", "2026-12-13")).toBe(false);
  });
});

describe("isFreeBookingDate", () => {
  it("starts the day after the next working day", () => {
    expect(isFreeBookingDate("2026-12-11", "2026-12-11")).toBe(false); // today
    expect(isFreeBookingDate("2026-12-12", "2026-12-11")).toBe(false); // next working day
    expect(isFreeBookingDate("2026-12-14", "2026-12-11")).toBe(true); // the day after (Sunday skipped)
  });
  it("from a Thursday the next working day is Friday and Saturday is free", () => {
    expect(isFreeBookingDate("2026-12-11", "2026-12-10")).toBe(false);
    expect(isFreeBookingDate("2026-12-12", "2026-12-10")).toBe(true);
  });
  it("from a Saturday the next working day is Monday and Tuesday is free", () => {
    expect(isFreeBookingDate("2026-12-14", "2026-12-12")).toBe(false);
    expect(isFreeBookingDate("2026-12-15", "2026-12-12")).toBe(true);
  });
  it("from a Sunday the next working day is Monday", () => {
    expect(isFreeBookingDate("2026-12-14", "2026-12-13")).toBe(false);
    expect(isFreeBookingDate("2026-12-15", "2026-12-13")).toBe(true);
  });
  it("is false for Sundays, the past and anything beyond 30 days", () => {
    expect(isFreeBookingDate("2026-12-20", "2026-12-11")).toBe(false);
    expect(isFreeBookingDate("2026-12-01", "2026-12-11")).toBe(false);
    expect(isFreeBookingDate("2027-01-08", "2026-12-09")).toBe(true); // +30
    expect(isFreeBookingDate("2027-01-09", "2026-12-09")).toBe(false); // +31
  });
});

describe("bookingDateProblem", () => {
  const TODAY = "2026-12-11";
  it("is null for a bookable date", () => expect(bookingDateProblem("2026-12-14", TODAY)).toBeNull());
  it("names each reason", () => {
    expect(bookingDateProblem("2026-12-10", TODAY)).toMatch(/ya pasó/);
    expect(bookingDateProblem("2026-12-13", TODAY)).toMatch(/domingo/i);
    expect(bookingDateProblem("2027-01-12", TODAY)).toMatch(/30 días/);
    expect(bookingDateProblem("12/12/2026", TODAY)).toMatch(/no es válida/);
    expect(bookingDateProblem("2026-02-30", TODAY)).toMatch(/no es válida/);
  });
});
