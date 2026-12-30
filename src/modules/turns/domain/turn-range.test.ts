import { describe, expect, it } from "vitest";
import { isMultiDay, MAX_RANGE_DAYS, rangeHref, resolveTurnRange } from "./turn-range";

const TODAY = "2026-12-04";

describe("resolveTurnRange", () => {
  it("defaults to today when nothing is given", () => {
    expect(resolveTurnRange({}, TODAY)).toEqual({ from: TODAY, to: TODAY });
  });

  it("reads desde and hasta", () => {
    expect(resolveTurnRange({ desde: "2026-12-01", hasta: "2026-12-03" }, TODAY)).toEqual({ from: "2026-12-01", to: "2026-12-03" });
  });

  it("swaps them when desde is after hasta", () => {
    expect(resolveTurnRange({ desde: "2026-12-03", hasta: "2026-12-01" }, TODAY)).toEqual({ from: "2026-12-01", to: "2026-12-03" });
  });

  it("uses the other end when only one is given", () => {
    expect(resolveTurnRange({ desde: "2026-12-01" }, TODAY)).toEqual({ from: "2026-12-01", to: "2026-12-01" });
    expect(resolveTurnRange({ hasta: "2026-12-02" }, TODAY)).toEqual({ from: "2026-12-02", to: "2026-12-02" });
  });

  it("keeps the old single-day fecha link working", () => {
    expect(resolveTurnRange({ fecha: "2026-11-30" }, TODAY)).toEqual({ from: "2026-11-30", to: "2026-11-30" });
  });

  it("ignores values that are not dates", () => {
    expect(resolveTurnRange({ desde: "ayer", hasta: "2026-13-45" }, TODAY)).toEqual({ from: TODAY, to: TODAY });
    expect(resolveTurnRange({ desde: ["2026-12-01"] }, TODAY)).toEqual({ from: TODAY, to: TODAY });
  });

  it("caps a range that is too long, keeping its end", () => {
    const range = resolveTurnRange({ desde: "2025-01-01", hasta: "2026-12-04" }, TODAY);
    expect(range.to).toBe("2026-12-04");
    expect(range.from).toBe("2026-09-06");
    expect(MAX_RANGE_DAYS).toBe(90);
  });
});

describe("isMultiDay", () => {
  it("is false for a single day and true otherwise", () => {
    expect(isMultiDay({ from: TODAY, to: TODAY })).toBe(false);
    expect(isMultiDay({ from: "2026-12-01", to: TODAY })).toBe(true);
  });
});

describe("rangeHref", () => {
  it("is the bare page for today", () => {
    expect(rangeHref({ from: TODAY, to: TODAY }, TODAY)).toBe("/enturnamientos");
  });

  it("carries desde and hasta otherwise", () => {
    expect(rangeHref({ from: "2026-12-01", to: "2026-12-03" }, TODAY)).toBe("/enturnamientos?desde=2026-12-01&hasta=2026-12-03");
  });
});

describe("rangeHref with a view", () => {
  it("keeps the view while the range changes, today included", () => {
    expect(rangeHref({ from: TODAY, to: TODAY }, TODAY, "programacion")).toBe("/enturnamientos?vista=programacion");
    expect(rangeHref({ from: "2026-12-01", to: "2026-12-03" }, TODAY, "programacion")).toBe("/enturnamientos?desde=2026-12-01&hasta=2026-12-03&vista=programacion");
  });

  it("leaves the default view out", () => {
    expect(rangeHref({ from: TODAY, to: TODAY }, TODAY, "solicitudes")).toBe("/enturnamientos");
  });
});
