import { describe, expect, it } from "vitest";
import {
  buildMuleWeek,
  clashLabel,
  datesBetween,
  freeDays,
  freeDaysTitle,
  freeMules,
  groupName,
  isMuleClass,
  MULE_GROUPS,
  muleAlert,
  muleAssignNotice,
  muleKey,
  muleScheduleWarning,
  needsActiveVehicle,
  planAssignment,
  planDrop,
  type DropSource,
  resolveWeek,
  shiftWeek,
  type Mule,
  type MuleEntry,
} from "./mule-allotment";

describe("groups", () => {
  it("keeps the fixed order", () => {
    expect(MULE_GROUPS).toEqual(["esperanza", "maria", "yohana"]);
  });

  it("names them in running text", () => {
    expect(MULE_GROUPS.map(groupName)).toEqual(["Esperanza", "María", "Yohana (Costa)"]);
  });

  it("only treats tractor units as mulas", () => {
    expect(isMuleClass("Tractocamión")).toBe(true);
    expect(isMuleClass("Camión")).toBe(false);
  });
});

describe("resolveWeek", () => {
  // 2026-12-30 is a Wednesday.
  const today = "2026-12-30";

  it("resolves any day to its Monday", () => {
    expect(resolveWeek("2026-12-28", today)).toBe("2026-12-28");
    expect(resolveWeek("2027-01-03", today)).toBe("2026-12-28");
    expect(resolveWeek("2027-01-04", today)).toBe("2027-01-04");
  });

  it("falls back to the current week for anything invalid", () => {
    for (const value of [undefined, "", "hoy", "2026-02-31", ["2027-01-04"], 5]) expect(resolveWeek(value, today)).toBe("2026-12-28");
  });

  it("moves by whole weeks", () => {
    expect(shiftWeek("2026-12-28", 1)).toBe("2027-01-04");
    expect(shiftWeek("2026-12-28", -1)).toBe("2026-12-21");
  });

  it("lists both ends of a range", () => {
    expect(datesBetween("2026-12-31", "2027-01-02")).toEqual(["2026-12-31", "2027-01-01", "2027-01-02"]);
  });
});

describe("vehicle status by date", () => {
  const today = "2026-12-30";

  it("requires an active vehicle from today on, also for a range that starts in the past", () => {
    expect(needsActiveVehicle(["2026-12-28", "2026-12-29"], today)).toBe(false);
    expect(needsActiveVehicle(["2026-12-29", "2026-12-30"], today)).toBe(true);
    expect(needsActiveVehicle(["2027-01-05"], today)).toBe(true);
  });

  it("alerts a stopped vehicle from today on only", () => {
    expect(muleAlert("IN_WORKSHOP", "2026-12-30", today)).toBe("En taller");
    expect(muleAlert("IDLE", "2027-01-02", today)).toBe("Quieta");
    expect(muleAlert("IN_WORKSHOP", "2026-12-29", today)).toBeNull();
    expect(muleAlert("ACTIVE", "2026-12-30", today)).toBeNull();
    expect(muleAlert(null, "2026-12-30", today)).toBeNull();
  });
});

describe("planAssignment", () => {
  const dates = ["2026-12-30", "2026-12-31", "2027-01-01"];
  const rows = [
    { date: "2026-12-30", group: "yohana" as const },
    { date: "2026-12-31", group: "maria" as const },
  ];

  it("inserts the free days and leaves the ones already in the group", () => {
    expect(planAssignment(dates, "yohana", [rows[0]], [])).toEqual({ ok: true, inserts: ["2026-12-31", "2027-01-01"], moves: [] });
  });

  it("returns the clashes and plans nothing while one is undecided", () => {
    expect(planAssignment(dates, "yohana", rows, [])).toEqual({ ok: false, clashes: [{ date: "2026-12-31", group: "maria" }] });
  });

  it("moves or keeps as decided", () => {
    expect(planAssignment(dates, "yohana", rows, [{ date: "2026-12-31", from: "maria", action: "move" }])).toEqual({ ok: true, inserts: ["2027-01-01"], moves: ["2026-12-31"] });
    expect(planAssignment(dates, "yohana", rows, [{ date: "2026-12-31", from: "maria", action: "keep" }])).toEqual({ ok: true, inserts: ["2027-01-01"], moves: [] });
  });

  it("asks again when the clashing group is not the one that was seen", () => {
    expect(planAssignment(dates, "yohana", rows, [{ date: "2026-12-31", from: "esperanza", action: "move" }])).toEqual({ ok: false, clashes: [{ date: "2026-12-31", group: "maria" }] });
  });

  it("never assigns a day the user chose to leave, even if it is free now", () => {
    expect(planAssignment(["2027-01-01"], "yohana", [], [{ date: "2027-01-01", from: "maria", action: "keep" }])).toEqual({ ok: true, inserts: [], moves: [] });
  });
});

describe("notices", () => {
  it("warns the schedule only about a group other than Esperanza", () => {
    expect(muleScheduleWarning("maria")).toBe("Esta mula es de María ese día.");
    expect(muleScheduleWarning("yohana")).toBe("Esta mula es de Yohana (Costa) ese día.");
    expect(muleScheduleWarning("esperanza")).toBeNull();
    expect(muleScheduleWarning(undefined)).toBeNull();
  });

  it("tells the assign panel any group", () => {
    expect(muleAssignNotice("esperanza")).toBe("Mula de Esperanza ese día.");
    expect(muleAssignNotice(undefined)).toBeNull();
  });

  it("words the keep choice of a clash", () => {
    expect(clashLabel("maria")).toBe("Dejar con María");
  });

  it("keys by date and vehicle", () => {
    expect(muleKey("2026-12-30", 4)).toBe("2026-12-30|4");
  });
});

describe("buildMuleWeek", () => {
  const mules: Mule[] = [
    { id: 1, plate: "JSL-986", status: "ACTIVE" },
    { id: 2, plate: "SKG-868", status: "IN_WORKSHOP" },
    { id: 3, plate: "TRN-084", status: "ACTIVE" },
  ];
  const entry = (over: Partial<MuleEntry>): MuleEntry => ({ id: 1, date: "2026-12-30", vehicleId: 1, plate: "JSL-986", group: "maria", status: "pendiente", comment: "", version: 1, vehicleStatus: "ACTIVE", ...over });
  const week = buildMuleWeek({
    monday: "2026-12-28",
    today: "2026-12-30",
    mules,
    entries: [entry({}), entry({ id: 2, vehicleId: 2, plate: "SKG-868", group: "yohana", vehicleStatus: "IN_WORKSHOP" }), entry({ id: 3, date: "2026-12-29", vehicleId: 2, plate: "SKG-868", vehicleStatus: "IN_WORKSHOP" })],
    holidays: [{ date: "2027-01-01", name: "Año Nuevo" }],
    notes: [{ date: "2026-12-30", note: "Restricción 10am - 11pm" }],
    changes: [
      { date: "2026-12-30", vehicleId: 1, plate: "JSL-986", by: "Ana", at: new Date("2026-12-29T10:00:00Z") },
      { date: "2026-12-30", vehicleId: 1, plate: "JSL-986", by: "Leidy", at: new Date("2026-12-30T10:00:00Z") },
    ],
  });
  const day = (date: string) => week.find((d) => d.date === date)!;

  it("runs Monday to Sunday and highlights today", () => {
    expect(week.map((d) => d.date)).toEqual(datesBetween("2026-12-28", "2027-01-03"));
    expect(week.filter((d) => d.isToday).map((d) => d.date)).toEqual(["2026-12-30"]);
  });

  it("marks Sundays and holidays", () => {
    expect(day("2027-01-01")).toMatchObject({ marker: "FESTIVO", holidayName: "Año Nuevo" });
    expect(day("2027-01-03")).toMatchObject({ marker: "DOMINGO", holidayName: null });
    expect(day("2026-12-30").marker).toBeNull();
    expect(day("2026-12-30").note).toBe("Restricción 10am - 11pm");
  });

  it("puts each mula in its group with its alert and last change", () => {
    expect(day("2026-12-30").groups.maria).toMatchObject([{ plate: "JSL-986", alert: null, lastChange: { by: "Leidy" } }]);
    expect(day("2026-12-30").groups.yohana).toMatchObject([{ plate: "SKG-868", alert: "En taller", lastChange: null }]);
    expect(day("2026-12-29").groups.maria).toMatchObject([{ plate: "SKG-868", alert: null }]);
    expect(day("2026-12-30").pending).toBe(2);
  });

  it("keeps the last change of a mula whose vehicle was deleted", () => {
    const [monday] = buildMuleWeek({
      monday: "2026-12-28",
      today: "2026-12-30",
      mules: [],
      entries: [{ id: 9, date: "2026-12-28", vehicleId: null, plate: "TRN-084", group: "maria", status: "pendiente", comment: "", version: 1, vehicleStatus: null }],
      holidays: [],
      notes: [],
      changes: [{ date: "2026-12-28", vehicleId: 7, plate: "TRN-084", by: "Leidy", at: new Date("2026-12-28T15:00:00Z") }],
    });
    expect(monday.groups.maria[0].lastChange).toMatchObject({ by: "Leidy" });
  });

  it("lists as free the active mulas not allotted that day", () => {
    expect(day("2026-12-30").free.map((m) => m.plate)).toEqual(["TRN-084"]);
    expect(day("2026-12-28").free.map((m) => m.plate)).toEqual(["JSL-986", "TRN-084"]);
  });
});

describe("freeMules", () => {
  const mule = (id: number): Mule => ({ id, plate: `AAA-00${id}`, status: "ACTIVE" });
  const day = (date: string, ids: number[]) => ({ date, free: ids.map(mule) });
  const days = [day("2026-12-28", [1, 2, 3]), day("2026-12-29", [1]), day("2026-12-30", [1, 2]), day("2026-12-31", [1])];

  it("lists each mula once with its free days, the ones free every day first", () => {
    expect(freeMules([day("2027-01-04", [2, 1]), day("2027-01-05", [1])])).toEqual([
      { mule: mule(1), dates: ["2027-01-04", "2027-01-05"], everyDay: true },
      { mule: mule(2), dates: ["2027-01-04"], everyDay: false },
    ]);
  });

  it("only lists the days it is given", () => {
    expect(freeMules(days).map((f) => [f.mule.id, f.dates.length])).toEqual([[1, 4], [2, 2], [3, 1]]);
    expect(freeMules(days.slice(3)).map((f) => f.mule.id)).toEqual([1]);
  });
});

describe("freeDays", () => {
  // Monday 2026-12-28 to Sunday 2027-01-03, with Friday as a holiday.
  const week = (holidays: string[] = ["2027-01-01"]) =>
    datesBetween("2026-12-28", "2027-01-03").map((date, i) => ({ date, marker: holidays.includes(date) ? ("FESTIVO" as const) : i === 6 ? ("DOMINGO" as const) : null }));
  const shown = (today: string, holidays?: string[]) => freeDays(week(holidays), today).map((d) => d.date.slice(8));
  const title = (today: string, holidays?: string[]) => freeDaysTitle(freeDays(week(holidays), today), today);

  it("leaves out the days already gone, Sundays and holidays", () => {
    expect(shown("2026-12-30")).toEqual(["30", "31", "02"]);
    expect(title("2026-12-30")).toBe("Libres de hoy al sábado");
  });

  it("takes the whole of another week but its rest days", () => {
    expect(shown("2026-12-20")).toEqual(["28", "29", "30", "31", "02"]);
    expect(shown("2027-01-10")).toEqual(["28", "29", "30", "31", "02"]);
    for (const today of ["2026-12-20", "2026-12-28", "2027-01-10"]) expect(title(today)).toBe("Libres toda la semana");
  });

  it("starts at the next working day on a holiday", () => {
    expect(title("2027-01-01")).toBe("Libres el sábado");
    expect(title("2026-12-29", ["2026-12-29"])).toBe("Libres del miércoles al sábado");
  });

  it("names the last working day, and today alone", () => {
    expect(title("2026-12-30", ["2027-01-02"])).toBe("Libres de hoy al viernes");
    expect(title("2027-01-02")).toBe("Libres hoy");
  });

  it("has none when only Sundays and holidays are left", () => {
    expect(shown("2027-01-03")).toEqual([]);
  });
});

describe("planDrop", () => {
  const free: DropSource = { kind: "free", date: "2026-12-30", vehicleId: 3, plate: "TRN-084" };
  const chip: DropSource = { kind: "chip", id: 1, version: 2, date: "2026-12-30", group: "maria", vehicleId: 1, plate: "JSL-986" };
  const entries = [
    { date: "2026-12-30", vehicleId: 1, group: "maria" as const },
    { date: "2026-12-31", vehicleId: 1, group: "maria" as const },
    { date: "2027-01-01", vehicleId: 1, group: "yohana" as const },
    { date: "2026-12-31", vehicleId: 3, group: "yohana" as const },
  ];
  const cell = (date: string, group: "esperanza" | "maria" | "yohana") => ({ kind: "cell" as const, date, group });
  const libres = (date: string) => ({ kind: "libres" as const, date });
  const seen = { id: 1, version: 2 };

  it("assigns a free plate on the day of the target cell", () => {
    expect(planDrop(free, cell("2026-12-30", "maria"), entries)).toEqual({ kind: "assign", vehicleId: 3, plate: "TRN-084", date: "2026-12-30", group: "maria" });
    expect(planDrop(free, cell("2027-01-02", "maria"), entries)).toMatchObject({ kind: "assign", date: "2027-01-02" });
  });

  it("asks when the free plate already has another group on the target day, and ignores the same one", () => {
    expect(planDrop(free, cell("2026-12-31", "maria"), entries)).toEqual({ kind: "clash", vehicleId: 3, plate: "TRN-084", date: "2026-12-31", group: "maria", current: "yohana" });
    expect(planDrop(free, cell("2026-12-31", "yohana"), entries)).toBeNull();
  });

  it("moves or removes a chip within its day", () => {
    expect(planDrop(chip, cell("2026-12-30", "esperanza"), entries)).toEqual({ kind: "move", seen, plate: "JSL-986", date: "2026-12-30", group: "esperanza" });
    expect(planDrop(chip, libres("2026-12-30"), entries)).toEqual({ kind: "remove", seen, plate: "JSL-986", date: "2026-12-30" });
  });

  it("copies a chip to another day", () => {
    expect(planDrop(chip, cell("2027-01-02", "maria"), entries)).toEqual({ kind: "copy", vehicleId: 1, plate: "JSL-986", date: "2027-01-02", group: "maria" });
    expect(planDrop(chip, cell("2027-01-01", "maria"), entries)).toMatchObject({ kind: "clash", current: "yohana" });
    expect(planDrop(chip, cell("2026-12-31", "maria"), entries)).toBeNull();
  });

  it("does nothing on its own cell or on the free row of another day", () => {
    expect(planDrop(chip, cell("2026-12-30", "maria"), entries)).toBeNull();
    expect(planDrop(chip, libres("2026-12-31"), entries)).toBeNull();
    expect(planDrop(free, libres("2026-12-30"), entries)).toBeNull();
    expect(planDrop(free, libres("2026-12-31"), entries)).toBeNull();
  });

  it("removes a chip dropped on the free row of the whole week, whatever its day", () => {
    expect(planDrop(chip, { kind: "libres", date: null }, entries)).toEqual({ kind: "remove", seen, plate: "JSL-986", date: "2026-12-30" });
    expect(planDrop(free, { kind: "libres", date: null }, entries)).toBeNull();
  });

  it("never copies a deleted vehicle", () => {
    expect(planDrop({ ...chip, vehicleId: null }, cell("2027-01-02", "maria"), entries)).toBeNull();
    expect(planDrop({ ...chip, vehicleId: null }, libres("2026-12-30"), entries)).toMatchObject({ kind: "remove" });
  });
});
