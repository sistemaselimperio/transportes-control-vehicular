import { describe, expect, it } from "vitest";
import { EMPLOYEE_TABS, EMPTY_FIELD, fieldValue, initialsOf, oneLine, parseEmployeeTab, sortNewestFirst } from "./employee-detail-tabs";

describe("parseEmployeeTab", () => {
  it("reads a known tab of the query string", () => {
    expect(parseEmployeeTab("vacaciones")).toBe("vacaciones");
    expect(parseEmployeeTab(["retiros", "datos"])).toBe("retiros");
  });

  it("opens Datos for a missing or unknown tab", () => {
    expect(parseEmployeeTab(undefined)).toBe("datos");
    expect(parseEmployeeTab("nada")).toBe("datos");
    expect(parseEmployeeTab("")).toBe("datos");
  });

  it("lists Datos first and Retiros last, with no nested levels", () => {
    expect(EMPLOYEE_TABS[0]).toBe("datos");
    expect(EMPLOYEE_TABS.at(-1)).toBe("retiros");
    expect(EMPLOYEE_TABS).toHaveLength(7);
  });
});

describe("fieldValue", () => {
  it("shows a dash for blank values", () => {
    expect(fieldValue(null)).toBe(EMPTY_FIELD);
    expect(fieldValue(undefined)).toBe(EMPTY_FIELD);
    expect(fieldValue("   ")).toBe(EMPTY_FIELD);
  });

  it("keeps real values trimmed", () => {
    expect(fieldValue(" Bogotá ")).toBe("Bogotá");
    expect(fieldValue("0")).toBe("0");
  });
});

describe("sortNewestFirst", () => {
  it("orders by date descending without mutating the input", () => {
    const rows = [{ id: "a", d: "2026-01-05" }, { id: "b", d: "2026-11-30" }, { id: "c", d: "2026-06-01" }];
    expect(sortNewestFirst(rows, (r) => r.d).map((r) => r.id)).toEqual(["b", "c", "a"]);
    expect(rows.map((r) => r.id)).toEqual(["a", "b", "c"]);
  });

  it("keeps the original order of equal dates", () => {
    const rows = [{ id: "a", d: "2026-01-05" }, { id: "b", d: "2026-01-05" }];
    expect(sortNewestFirst(rows, (r) => r.d).map((r) => r.id)).toEqual(["a", "b"]);
  });
});

describe("oneLine", () => {
  it("collapses line breaks and repeated spaces", () => {
    expect(oneLine("Reposo\n  por gripa ")).toBe("Reposo por gripa");
  });

  it("gives a dash when there is nothing", () => {
    expect(oneLine(null)).toBe(EMPTY_FIELD);
    expect(oneLine(" \n ")).toBe(EMPTY_FIELD);
  });
});

describe("initialsOf", () => {
  it("takes the first letter of the first two words, uppercase", () => {
    expect(initialsOf("maría josé pérez")).toBe("MJ");
    expect(initialsOf("  Ana  ")).toBe("A");
  });

  it("falls back to a question mark for a blank name", () => {
    expect(initialsOf("")).toBe("?");
  });
});
