import { afterEach, describe, expect, it, vi } from "vitest";
import { SEASON_INIT_SCRIPT, isChristmasSeason } from "./season";

// Bogota is UTC-5 all year (no daylight saving), so local midnight is 05:00 UTC.
describe("isChristmasSeason", () => {
  it("starts on Dec 1 at 00:00 Bogota", () => {
    expect(isChristmasSeason(new Date("2026-12-01T00:00:00-05:00"))).toBe(true);
  });

  it("is off on Nov 30 at 23:59 Bogota", () => {
    expect(isChristmasSeason(new Date("2026-11-30T23:59:00-05:00"))).toBe(false);
  });

  it("covers the whole of December and the new year", () => {
    expect(isChristmasSeason(new Date("2026-12-25T12:00:00-05:00"))).toBe(true);
    expect(isChristmasSeason(new Date("2027-01-01T12:00:00-05:00"))).toBe(true);
  });

  it("ends after Jan 6 at 23:59 Bogota", () => {
    expect(isChristmasSeason(new Date("2027-01-06T23:59:00-05:00"))).toBe(true);
    expect(isChristmasSeason(new Date("2027-01-07T00:00:00-05:00"))).toBe(false);
  });

  it("follows the Bogota calendar day, not UTC", () => {
    // Still Jan 6 in Bogota although it is already Jan 7 in UTC.
    expect(isChristmasSeason(new Date("2027-01-07T03:00:00Z"))).toBe(true);
    // Still Nov 30 in Bogota although it is already Dec 1 in UTC.
    expect(isChristmasSeason(new Date("2026-12-01T03:00:00Z"))).toBe(false);
  });

  it("is off the rest of the year", () => {
    expect(isChristmasSeason(new Date("2026-06-15T12:00:00-05:00"))).toBe(false);
    expect(isChristmasSeason(new Date("2027-02-01T12:00:00-05:00"))).toBe(false);
  });
});

/** Runs the inline head script against a fake <html> at a given instant. */
function runInitScript(now: string, documentThrows = false) {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(now));
  const dataset: Record<string, string> = {};
  const document = {
    get documentElement() {
      if (documentThrows) throw new Error("blocked");
      return { dataset };
    },
  };
  new Function("document", SEASON_INIT_SCRIPT)(document);
  return dataset.season;
}

describe("SEASON_INIT_SCRIPT", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("marks <html> in season", () => {
    expect(runInitScript("2026-12-01T00:00:00-05:00")).toBe("christmas");
    expect(runInitScript("2027-01-07T03:00:00Z")).toBe("christmas");
  });

  it("leaves <html> untouched out of season", () => {
    expect(runInitScript("2026-11-30T23:59:00-05:00")).toBeUndefined();
    expect(runInitScript("2027-01-07T00:00:00-05:00")).toBeUndefined();
  });

  it("does not break the page when something throws", () => {
    expect(() => runInitScript("2026-12-10T12:00:00-05:00", true)).not.toThrow();
  });
});
