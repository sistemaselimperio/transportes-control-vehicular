import { describe, expect, it } from "vitest";
import { isFarFromToday } from "./date-distance";

describe("isFarFromToday", () => {
  const today = "2026-11-30";

  it("accepts dates within a year either way", () => {
    expect(isFarFromToday("2026-11-27", today)).toBe(false);
    expect(isFarFromToday("2025-12-01", today)).toBe(false);
    expect(isFarFromToday("2027-11-29", today)).toBe(false);
  });

  it("flags a year guessed a decade off", () => {
    expect(isFarFromToday("2016-11-27", today)).toBe(true);
    expect(isFarFromToday("2076-11-24", today)).toBe(true);
  });

  it("says nothing about a blank or unreadable date", () => {
    expect(isFarFromToday("", today)).toBe(false);
    expect(isFarFromToday("27/11/26", today)).toBe(false);
  });
});
