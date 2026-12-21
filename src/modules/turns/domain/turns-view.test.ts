import { describe, expect, it } from "vitest";
import { parseTurnsView, TURNS_VIEW_PARAM } from "./turns-view";

describe("parseTurnsView", () => {
  it("opens the alerts when asked and allowed", () => {
    expect(parseTurnsView("alertas", true)).toBe("alertas");
  });

  it("never opens the alerts for someone who may not see them", () => {
    expect(parseTurnsView("alertas", false)).toBe("solicitudes");
  });

  it("falls back to the requests for anything unknown", () => {
    for (const value of [undefined, "", "otra", ["alertas"], 3, null]) expect(parseTurnsView(value, true)).toBe("solicitudes");
  });

  it("uses `vista` as the search param", () => {
    expect(TURNS_VIEW_PARAM).toBe("vista");
  });
});
