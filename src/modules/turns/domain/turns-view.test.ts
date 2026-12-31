import { describe, expect, it } from "vitest";
import { parseTurnsView, TURNS_VIEW_PARAM, turnsViews } from "./turns-view";

describe("turnsViews", () => {
  it("offers the requests and the mulas to everyone and each other view to who has it", () => {
    expect(turnsViews({ alerts: false, schedule: false })).toEqual(["solicitudes", "mulas"]);
    expect(turnsViews({ alerts: true, schedule: false })).toEqual(["solicitudes", "alertas", "mulas"]);
    expect(turnsViews({ alerts: false, schedule: true })).toEqual(["solicitudes", "programacion", "mulas"]);
    expect(turnsViews({ alerts: true, schedule: true })).toEqual(["solicitudes", "alertas", "programacion", "mulas"]);
  });
});

describe("parseTurnsView", () => {
  it("opens a view the user has", () => {
    expect(parseTurnsView("alertas", ["solicitudes", "alertas"])).toBe("alertas");
    expect(parseTurnsView("programacion", ["solicitudes", "programacion"])).toBe("programacion");
  });

  it("opens the mulas", () => {
    expect(parseTurnsView("mulas", turnsViews({ alerts: false, schedule: false }))).toBe("mulas");
  });

  it("never opens a view the user does not have", () => {
    expect(parseTurnsView("alertas", ["solicitudes"])).toBe("solicitudes");
    expect(parseTurnsView("programacion", ["solicitudes", "alertas"])).toBe("solicitudes");
  });

  it("falls back to the requests for anything unknown", () => {
    for (const value of [undefined, "", "otra", ["alertas"], 3, null]) expect(parseTurnsView(value, ["solicitudes", "alertas"])).toBe("solicitudes");
  });

  it("uses `vista` as the search param", () => {
    expect(TURNS_VIEW_PARAM).toBe("vista");
  });
});
