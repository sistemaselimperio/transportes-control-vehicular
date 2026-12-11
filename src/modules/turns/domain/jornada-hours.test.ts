import { describe, expect, it } from "vitest";
import { DEFAULT_HOURS, hoursOf, windowsFromHours } from "./jornada-hours";
import { validateWindow } from "./turn-rules";

describe("windowsFromHours", () => {
  it("puts the early window on the previous day and the same-day one on the date", () => {
    const w = windowsFromHours("2026-12-10", DEFAULT_HOURS);
    expect(w.earlyOpensAt.toISOString()).toBe("2026-12-09T12:00:00.000Z");
    expect(w.earlyClosesAt.toISOString()).toBe("2026-12-09T22:00:00.000Z");
    expect(w.opensAt.toISOString()).toBe("2026-12-10T11:00:00.000Z");
    expect(w.closesAt.toISOString()).toBe("2026-12-10T23:00:00.000Z");
    expect(w.dayWindowEnabled).toBe(true);
  });

  it("puts the early window of a Monday on the Saturday before", () => {
    const w = windowsFromHours("2026-12-14", DEFAULT_HOURS);
    expect(w.earlyOpensAt.toISOString()).toBe("2026-12-12T12:00:00.000Z");
  });

  it("keeps the switch of the same-day window", () => {
    expect(windowsFromHours("2026-12-10", { ...DEFAULT_HOURS, dayWindowEnabled: false }).dayWindowEnabled).toBe(false);
  });
});

describe("hoursOf", () => {
  it("starts from 07:00 - 17:00 the day before and 06:00 - 18:00 on the day when there is no jornada yet", () => {
    expect(hoursOf(null)).toEqual({ earlyOpensTime: "07:00", earlyClosesTime: "17:00", opensTime: "06:00", closesTime: "18:00", dayWindowEnabled: true });
  });

  it("copies the hours and the switch of the last jornada", () => {
    const last = windowsFromHours("2026-12-10", { earlyOpensTime: "08:30", earlyClosesTime: "16:00", opensTime: "05:45", closesTime: "12:00", dayWindowEnabled: false });
    expect(hoursOf(last)).toEqual({ earlyOpensTime: "08:30", earlyClosesTime: "16:00", opensTime: "05:45", closesTime: "12:00", dayWindowEnabled: false });
  });

  it("is a valid pair of windows by default", () => {
    const w = windowsFromHours("2026-12-10", DEFAULT_HOURS);
    expect(validateWindow(w.earlyOpensAt, w.earlyClosesAt)).toBeNull();
    expect(validateWindow(w.opensAt, w.closesAt)).toBeNull();
  });
});
