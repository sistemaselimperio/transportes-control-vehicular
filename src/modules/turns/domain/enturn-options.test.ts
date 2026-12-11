import { describe, expect, it } from "vitest";
import { enturnOptions } from "./enturn-options";
import { windowsFromHours, DEFAULT_HOURS } from "./jornada-hours";
import type { TurnDayRow } from "./turn-board";
import type { TurnActor } from "./turn-rules";

// Friday 2026-12-11 is "today"; Saturday 12-12 is the next jornada. Hours 07:00-17:00 early, 06:00-18:00 same day.
const jornada = (id: number, date: string, over: Partial<TurnDayRow> = {}): TurnDayRow => ({ id, date, ...windowsFromHours(date, DEFAULT_HOURS), ...over });
const TODAY = "2026-12-11";
const today = jornada(1, TODAY);
const next = jornada(2, "2026-12-12");
// 10:00 Bogotá on Friday: the early window of Saturday (Friday 07-17) and today's own window (06-18) are both open.
const BOTH_OPEN = new Date("2026-12-11T15:00:00Z");
// 17:30 Bogotá: only today's window is open.
const ONLY_TODAY = new Date("2026-12-11T22:30:00Z");
// 19:00 Bogotá: nothing is open.
const NONE = new Date("2026-12-12T00:00:00Z");

const enturner: TurnActor = { userId: "e1", canAdmin: false, canEnturn: true, requiresClientLocation: false, requiresCompanyPoint: false };
const admin: TurnActor = { userId: "a", canAdmin: true, canEnturn: false, requiresClientLocation: false, requiresCompanyPoint: false };

describe("enturnOptions", () => {
  it("offers the next jornada first and today second when both windows are open", () => {
    const { options, defaultDayId } = enturnOptions({ actor: enturner, days: [today, next], today: TODAY, now: BOTH_OPEN, controlDate: TODAY });
    expect(options).toEqual([
      { dayId: 2, date: "2026-12-12", kind: "next", origin: "anticipada" },
      { dayId: 1, date: TODAY, kind: "today", origin: "del_dia" },
    ]);
    expect(defaultDayId).toBe(2);
  });

  it("offers only the jornadas with an open window for an enturner", () => {
    expect(enturnOptions({ actor: enturner, days: [today, next], today: TODAY, now: ONLY_TODAY, controlDate: TODAY }).options.map((o) => o.dayId)).toEqual([1]);
    expect(enturnOptions({ actor: enturner, days: [today, next], today: TODAY, now: NONE, controlDate: TODAY })).toEqual({ options: [], defaultDayId: null });
  });

  it("does not offer today when its same-day window is off", () => {
    const off = jornada(1, TODAY, { dayWindowEnabled: false });
    expect(enturnOptions({ actor: enturner, days: [off, next], today: TODAY, now: BOTH_OPEN, controlDate: TODAY }).options.map((o) => o.dayId)).toEqual([2]);
  });

  it("works without the next jornada", () => {
    expect(enturnOptions({ actor: enturner, days: [today], today: TODAY, now: BOTH_OPEN, controlDate: TODAY }).options.map((o) => o.dayId)).toEqual([1]);
  });

  it("offers an admin every jornada given, starting from the one on screen", () => {
    const past = jornada(3, "2026-12-09");
    const { options, defaultDayId } = enturnOptions({ actor: admin, days: [today, next, past], today: TODAY, now: NONE, controlDate: "2026-12-09" });
    expect(options.map((o) => [o.dayId, o.kind, o.origin])).toEqual([
      [2, "next", "anticipada"],
      [1, "today", "del_dia"],
      [3, "other", "del_dia"],
    ]);
    expect(defaultDayId).toBe(3);
  });

  it("defaults an admin looking at today to the next jornada, the day-before option comes first", () => {
    expect(enturnOptions({ actor: admin, days: [today, next], today: TODAY, now: BOTH_OPEN, controlDate: TODAY }).defaultDayId).toBe(2);
  });

  it("defaults an admin to the first option when the one on screen is not among them", () => {
    expect(enturnOptions({ actor: admin, days: [today, next], today: TODAY, now: NONE, controlDate: "2026-12-01" }).defaultDayId).toBe(2);
  });

  it("does not repeat a jornada given twice", () => {
    expect(enturnOptions({ actor: admin, days: [today, today, next], today: TODAY, now: NONE, controlDate: TODAY }).options).toHaveLength(2);
  });
});
