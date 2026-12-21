import { describe, expect, it } from "vitest";
import { HISTORY_SEARCH_MAX, HISTORY_TABS, historyQuery, parseHistorySearch, parseHistoryTab } from "./history-tab";

describe("parseHistorySearch", () => {
  it("is empty when missing", () => {
    expect(parseHistorySearch(undefined)).toBe("");
    expect(parseHistorySearch("")).toBe("");
    expect(parseHistorySearch([])).toBe("");
  });

  it("trims the term and collapses inner whitespace", () => {
    expect(parseHistorySearch("  frenos  ")).toBe("frenos");
    expect(parseHistorySearch("juan   perez")).toBe("juan perez");
    expect(parseHistorySearch("   ")).toBe("");
  });

  it("reads the first value of a repeated param", () => {
    expect(parseHistorySearch(["luces", "frenos"])).toBe("luces");
  });

  it("caps the length and trims what the cut leaves", () => {
    const long = "a".repeat(HISTORY_SEARCH_MAX + 50);
    expect(parseHistorySearch(long)).toHaveLength(HISTORY_SEARCH_MAX);
    expect(parseHistorySearch(`${"a".repeat(HISTORY_SEARCH_MAX - 1)} bbb`)).toBe("a".repeat(HISTORY_SEARCH_MAX - 1));
  });
});

describe("historyQuery", () => {
  it("sets the tab and the term, keeping other params", () => {
    expect(historyQuery("?foo=1", { tab: "bitacora", search: "aceite" })).toBe("foo=1&historial=bitacora&buscar=aceite");
  });

  it("drops the term when it is empty", () => {
    expect(historyQuery("buscar=x&historial=parte-diario", { tab: "parte-diario", search: "" })).toBe("historial=parte-diario");
  });

  it("encodes the term", () => {
    expect(historyQuery("", { tab: "preoperacionales", search: "a&b c" })).toBe("historial=preoperacionales&buscar=a%26b+c");
  });
});

describe("parseHistoryTab", () => {
  it("lists the tabs in display order", () => {
    expect(HISTORY_TABS.map((t) => t.key)).toEqual(["preoperacionales", "parte-diario", "bitacora"]);
  });

  it("accepts each known value", () => {
    expect(parseHistoryTab("preoperacionales")).toBe("preoperacionales");
    expect(parseHistoryTab("parte-diario")).toBe("parte-diario");
    expect(parseHistoryTab("bitacora")).toBe("bitacora");
  });

  it("falls back to the bitacora when missing or unknown", () => {
    expect(parseHistoryTab(undefined)).toBe("bitacora");
    expect(parseHistoryTab("")).toBe("bitacora");
    expect(parseHistoryTab("nope")).toBe("bitacora");
    expect(parseHistoryTab("viajes")).toBe("bitacora");
  });

  it("reads the first value of a repeated param", () => {
    expect(parseHistoryTab(["parte-diario", "bitacora"])).toBe("parte-diario");
  });
});
