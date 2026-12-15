import { describe, expect, it } from "vitest";
import { monthBounds, monthLabel, noveltyFiltersQuery, parseNoveltyFilters, parseNoveltyYear, shiftMonth } from "./novelty-filters";

const TODAY = "2026-12-12";

describe("parseNoveltyYear", () => {
  it("reads the year of the query string and defaults to the current one", () => {
    expect(parseNoveltyYear("2025", TODAY)).toBe(2025);
    expect(parseNoveltyYear(undefined, TODAY)).toBe(2026);
    expect(parseNoveltyYear(["2024", "2025"], TODAY)).toBe(2024);
  });

  it("falls back to the current year for anything odd", () => {
    expect(parseNoveltyYear("abc", TODAY)).toBe(2026);
    expect(parseNoveltyYear("1850", TODAY)).toBe(2026);
    expect(parseNoveltyYear("20260", TODAY)).toBe(2026);
  });
});

describe("parseNoveltyFilters", () => {
  it("defaults to the current month with no search or company", () => {
    expect(parseNoveltyFilters({}, TODAY)).toEqual({ month: "2026-12", search: "", companyId: "" });
  });

  it("reads month, search and company", () => {
    expect(parseNoveltyFilters({ mes: "2026-08", q: " ana ", empresa: "c1" }, TODAY)).toEqual({ month: "2026-08", search: "ana", companyId: "c1" });
  });

  it("'todos' means every month", () => {
    expect(parseNoveltyFilters({ mes: "todos" }, TODAY).month).toBeNull();
  });

  it("a blank month (the month field cleared) means every month, unlike a missing one", () => {
    expect(parseNoveltyFilters({ mes: "" }, TODAY).month).toBeNull();
    expect(parseNoveltyFilters({}, TODAY).month).toBe("2026-12");
  });

  it("falls back to the current month for an invalid one", () => {
    expect(parseNoveltyFilters({ mes: "2026-13" }, TODAY).month).toBe("2026-12");
    expect(parseNoveltyFilters({ mes: "agosto" }, TODAY).month).toBe("2026-12");
  });
});

describe("monthBounds", () => {
  it("gives the first and last day of the month", () => {
    expect(monthBounds("2026-08")).toEqual({ from: "2026-08-01", to: "2026-08-31" });
    expect(monthBounds("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthBounds("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });
});

describe("shiftMonth", () => {
  it("moves across year boundaries", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-08", 0)).toBe("2026-08");
  });
});

describe("monthLabel", () => {
  it("writes the month in Spanish with its year", () => {
    expect(monthLabel("2026-12")).toBe("Diciembre 2026");
    expect(monthLabel("2027-01")).toBe("Enero 2027");
    expect(monthLabel("2026-08")).toBe("Agosto 2026");
  });
});

describe("noveltyFiltersQuery", () => {
  it("always carries the month, and leaves blank filters out", () => {
    expect(noveltyFiltersQuery({ month: "2026-12", search: "", companyId: "" })).toBe("mes=2026-12");
  });

  it("writes every month as 'todos' so it is not mistaken for the default", () => {
    expect(noveltyFiltersQuery({ month: null, search: "", companyId: "" })).toBe("mes=todos");
  });

  it("carries search and company", () => {
    expect(noveltyFiltersQuery({ month: "2026-08", search: "ana pérez", companyId: "c1" })).toBe("mes=2026-08&q=ana+p%C3%A9rez&empresa=c1");
  });

  it("round-trips through the parser", () => {
    const filters = { month: null, search: "ana", companyId: "c1" };
    const params = Object.fromEntries(new URLSearchParams(noveltyFiltersQuery(filters)));
    expect(parseNoveltyFilters(params, TODAY)).toEqual(filters);
  });
});
