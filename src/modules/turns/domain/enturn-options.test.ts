import { describe, expect, it } from "vitest";
import { enturnDateAvailability, enturnOptions } from "./enturn-options";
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
    const { options, defaultDate } = enturnOptions({ actor: enturner, days: [today, next], today: TODAY, now: BOTH_OPEN, controlDate: TODAY });
    expect(options).toEqual([
      { date: "2026-12-12", kind: "next", origin: "anticipada" },
      { date: TODAY, kind: "today", origin: "del_dia" },
    ]);
    expect(defaultDate).toBe("2026-12-12");
  });

  it("offers only the jornadas with an open window for an enturner", () => {
    expect(enturnOptions({ actor: enturner, days: [today, next], today: TODAY, now: ONLY_TODAY, controlDate: TODAY }).options.map((o) => o.date)).toEqual([TODAY]);
    expect(enturnOptions({ actor: enturner, days: [today, next], today: TODAY, now: NONE, controlDate: TODAY }).options).toEqual([]);
  });

  it("does not offer today when its same-day window is off", () => {
    const off = jornada(1, TODAY, { dayWindowEnabled: false });
    expect(enturnOptions({ actor: enturner, days: [off, next], today: TODAY, now: BOTH_OPEN, controlDate: TODAY }).options.map((o) => o.date)).toEqual(["2026-12-12"]);
  });

  it("works without the next jornada", () => {
    expect(enturnOptions({ actor: enturner, days: [today], today: TODAY, now: BOTH_OPEN, controlDate: TODAY }).options.map((o) => o.date)).toEqual([TODAY]);
  });

  it("offers an admin today and the next jornada whatever the hour", () => {
    const { options } = enturnOptions({ actor: admin, days: [today, next], today: TODAY, now: NONE, controlDate: TODAY });
    expect(options.map((o) => [o.date, o.kind, o.origin])).toEqual([
      ["2026-12-12", "next", "anticipada"],
      [TODAY, "today", "del_dia"],
    ]);
  });

  it("ignores any jornada that is neither today nor the next one: those dates are free or past", () => {
    const past = jornada(3, "2026-12-09");
    const later = jornada(4, "2026-12-14");
    expect(enturnOptions({ actor: admin, days: [today, next, past, later], today: TODAY, now: NONE, controlDate: TODAY }).options.map((o) => o.date)).toEqual(["2026-12-12", TODAY]);
  });

  it("defaults to the next working day, also for an admin looking at today", () => {
    expect(enturnOptions({ actor: admin, days: [today, next], today: TODAY, now: BOTH_OPEN, controlDate: TODAY }).defaultDate).toBe("2026-12-12");
    expect(enturnOptions({ actor: enturner, days: [today, next], today: TODAY, now: BOTH_OPEN, controlDate: TODAY }).defaultDate).toBe("2026-12-12");
  });

  it("defaults an admin to the date on screen when it is a free date", () => {
    expect(enturnOptions({ actor: admin, days: [today, next], today: TODAY, now: NONE, controlDate: "2026-12-16" }).defaultDate).toBe("2026-12-16");
  });

  it("falls back to the next working day when the date on screen cannot be enturned (past, Sunday)", () => {
    expect(enturnOptions({ actor: admin, days: [today, next], today: TODAY, now: NONE, controlDate: "2026-12-01" }).defaultDate).toBe("2026-12-12");
    expect(enturnOptions({ actor: admin, days: [today, next], today: TODAY, now: NONE, controlDate: "2026-12-13" }).defaultDate).toBe("2026-12-12");
  });

  it("defaults an enturner with no open window to the first freely booked date", () => {
    expect(enturnOptions({ actor: enturner, days: [today, next], today: TODAY, now: NONE, controlDate: TODAY }).defaultDate).toBe("2026-12-14");
  });

  it("skips Sunday for that first free date: on a Saturday the next day is Monday and Tuesday is free", () => {
    expect(enturnOptions({ actor: enturner, days: [], today: "2026-12-12", now: NONE, controlDate: "2026-12-12" }).defaultDate).toBe("2026-12-15");
  });

  it("does not repeat a jornada given twice", () => {
    expect(enturnOptions({ actor: admin, days: [today, today, next], today: TODAY, now: NONE, controlDate: TODAY }).options).toHaveLength(2);
  });
});

describe("enturnDateAvailability", () => {
  const { options } = enturnOptions({ actor: enturner, days: [today, next], today: TODAY, now: ONLY_TODAY, controlDate: TODAY });

  it("takes the origin of the option for today", () => {
    expect(enturnDateAvailability({ date: TODAY, today: TODAY, options })).toEqual({ ok: true, origin: "del_dia" });
  });
  it("blocks the next working day while its window is closed", () => {
    expect(enturnDateAvailability({ date: "2026-12-12", today: TODAY, options })).toEqual({ ok: false, message: expect.stringMatching(/no recibe pedidos/) });
  });
  it("opens any later working day as anticipada, whatever the hour", () => {
    expect(enturnDateAvailability({ date: "2026-12-14", today: TODAY, options })).toEqual({ ok: true, origin: "anticipada" });
    expect(enturnDateAvailability({ date: "2027-01-09", today: "2026-12-11", options })).toEqual({ ok: true, origin: "anticipada" });
  });
  it("blocks Sundays, the past and dates beyond 30 days with the reason", () => {
    expect(enturnDateAvailability({ date: "2026-12-13", today: TODAY, options })).toEqual({ ok: false, message: expect.stringMatching(/domingo/i) });
    expect(enturnDateAvailability({ date: "2026-12-10", today: TODAY, options })).toEqual({ ok: false, message: expect.stringMatching(/ya pasó/) });
    expect(enturnDateAvailability({ date: "2027-01-12", today: TODAY, options })).toEqual({ ok: false, message: expect.stringMatching(/30 días/) });
  });
  it("blocks an empty date", () => {
    expect(enturnDateAvailability({ date: "", today: TODAY, options })).toEqual({ ok: false, message: expect.any(String) });
  });
});
