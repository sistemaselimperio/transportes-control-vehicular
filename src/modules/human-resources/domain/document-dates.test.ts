import { afterEach, describe, expect, it, vi } from "vitest";
import { calendarDaysInclusive, fmtDate, monthLong, parseDate, todayISO } from "./document-dates";

afterEach(() => vi.useRealTimers());

describe("fmtDate", () => {
  it("formats as dd/mmm/yyyy with a lowercase short month", () => {
    expect(fmtDate("2026-08-15")).toBe("15/ago/2026");
    expect(fmtDate("2026-01-05")).toBe("05/ene/2026");
  });
  it("shows a dash for a missing date", () => {
    expect(fmtDate(null)).toBe("—");
    expect(fmtDate(undefined)).toBe("—");
    expect(fmtDate("")).toBe("—");
  });
});

describe("monthLong / parseDate", () => {
  it("names the month with a capital letter and is empty out of range", () => {
    expect(monthLong(0)).toBe("Enero");
    expect(monthLong(11)).toBe("Diciembre");
    expect(monthLong(12)).toBe("");
  });
  it("parses an ISO day as a local date", () => {
    const d = parseDate("2026-08-15");
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 7, 15]);
  });
});

describe("todayISO", () => {
  it("is the local calendar day", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 12, 23, 30));
    expect(todayISO()).toBe("2026-12-12");
  });
});

describe("calendarDaysInclusive", () => {
  it("counts both ends", () => {
    expect(calendarDaysInclusive("2026-01-01", "2026-01-01")).toBe(1);
    expect(calendarDaysInclusive("2026-01-01", "2026-03-01")).toBe(60);
  });
  it("is zero when the end is before the start", () => {
    expect(calendarDaysInclusive("2026-03-01", "2026-01-01")).toBe(0);
  });
});
