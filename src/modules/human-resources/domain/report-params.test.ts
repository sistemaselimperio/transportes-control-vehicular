import { describe, expect, it } from "vitest";
import { parseReportParams, reportPeriodOptions } from "./report-params";

const TODAY = "2026-08-20";

describe("parseReportParams", () => {
  it("defaults to the current quincena, every company and every status", () => {
    expect(parseReportParams({}, TODAY)).toEqual({ periodKey: "2026-08-Q2", companyId: "", status: "todos" });
  });

  it("reads the filters", () => {
    const company = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
    expect(parseReportParams({ periodo: "2026-03-Q1", empresa: company, estado: "retirado" }, TODAY)).toEqual({ periodKey: "2026-03-Q1", companyId: company, status: "retirado" });
  });

  it("ignores a malformed period, company or status", () => {
    expect(parseReportParams({ periodo: "2026-13-Q1", empresa: "x", estado: "otro" }, TODAY)).toEqual({ periodKey: "2026-08-Q2", companyId: "", status: "todos" });
  });

  it("does not accept a quincena that has not started", () => {
    expect(parseReportParams({ periodo: "2026-09-Q1" }, TODAY).periodKey).toBe("2026-08-Q2");
  });

  it("does not accept a year outside the options", () => {
    expect(parseReportParams({ periodo: "2020-01-Q1" }, TODAY).periodKey).toBe("2026-08-Q2");
  });

  it("takes the first value of a repeated parameter", () => {
    expect(parseReportParams({ periodo: ["2026-01-Q1", "2026-02-Q1"] }, TODAY).periodKey).toBe("2026-01-Q1");
  });
});

describe("reportPeriodOptions", () => {
  it("lists last year and this year up to the current quincena, newest first", () => {
    const options = reportPeriodOptions(TODAY);
    expect(options[0]).toBe("2026-08-Q2");
    expect(options.at(-1)).toBe("2025-01-Q1");
    expect(options).toHaveLength(12 * 2 + 16);
    expect(options).not.toContain("2026-09-Q1");
  });

  it("includes the first half of the month only when it has started", () => {
    expect(reportPeriodOptions("2026-08-10")[0]).toBe("2026-08-Q1");
  });
});
