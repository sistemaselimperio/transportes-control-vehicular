import { describe, expect, it } from "vitest";
import { capacityWarning, defaultScheduleDate, liveCapacityWarning, pendingOutside, pendingTotal, rowActions, scheduleStatusMeta } from "./load-schedule-view-model";

describe("rowActions", () => {
  it("gives the admin the next step and the rest in the menu", () => {
    expect(rowActions("admin", "por_confirmar")).toEqual({ primary: "confirm", menu: ["confirmOther", "edit", "cancel"] });
    expect(rowActions("admin", "confirmado")).toEqual({ primary: "depart", menu: ["edit", "cancel"] });
    expect(rowActions("admin", "en_camino")).toEqual({ primary: "arrive", menu: ["undoDepart", "cancel"] });
    expect(rowActions("admin", "cumplido")).toEqual({ primary: null, menu: ["undoArrive"] });
    expect(rowActions("admin", "cancelado")).toEqual({ primary: null, menu: [] });
  });

  it("lets the proposer edit and delete pending rows and only look at the rest", () => {
    expect(rowActions("proposer", "por_confirmar")).toEqual({ primary: "edit", menu: ["delete"] });
    for (const status of ["confirmado", "en_camino", "cumplido", "cancelado"] as const) expect(rowActions("proposer", status)).toEqual({ primary: null, menu: [] });
  });
});

describe("capacity warnings", () => {
  const row = { plate: "GZZ184", weightTons: 9, capacity: 8 };

  it("warns on rows that are waiting or confirmed, not on history", () => {
    expect(capacityWarning({ ...row, status: "por_confirmar" })).toMatch(/supera/);
    expect(capacityWarning({ ...row, status: "confirmado", capacity: null })).toMatch(/capacidad registrada/);
    expect(capacityWarning({ ...row, status: "cumplido" })).toBeNull();
    expect(capacityWarning({ ...row, weightTons: 8, status: "por_confirmar" })).toBeNull();
  });

  it("warns while the weight is typed", () => {
    expect(liveCapacityWarning("8.001", { plate: "GZZ184", capacity: 8 })).toMatch(/supera/);
    expect(liveCapacityWarning("100", { plate: "GZZ184", capacity: null })).toMatch(/capacidad registrada/);
    expect(liveCapacityWarning("8000", { plate: "GZZ184", capacity: 8 })).toBeNull();
    expect(liveCapacityWarning("", { plate: "GZZ184", capacity: 8 })).toBeNull();
    expect(liveCapacityWarning("9000", undefined)).toBeNull();
  });
});

describe("pending rows", () => {
  const pending = [
    { date: "2026-12-30", count: 2 },
    { date: "2027-01-02", count: 1 },
  ];

  it("counts them all and names the dates outside the range", () => {
    expect(pendingTotal(pending)).toBe(3);
    expect(pendingOutside(pending, { from: "2026-12-30", to: "2026-12-30" })).toEqual([{ date: "2027-01-02", count: 1 }]);
    expect(pendingOutside(pending, { from: "2026-12-30", to: "2027-01-02" })).toEqual([]);
  });
});

describe("defaultScheduleDate", () => {
  it("starts on the first day shown, never in the past", () => {
    expect(defaultScheduleDate({ from: "2027-01-02", to: "2027-01-03" }, "2026-12-30")).toBe("2027-01-02");
    expect(defaultScheduleDate({ from: "2026-12-01", to: "2026-12-30" }, "2026-12-30")).toBe("2026-12-30");
  });
});

describe("scheduleStatusMeta", () => {
  it("labels the statuses in Spanish", () => {
    expect(scheduleStatusMeta("por_confirmar").label).toBe("Por confirmar");
    expect(scheduleStatusMeta("en_camino").label).toBe("En camino");
  });
});
