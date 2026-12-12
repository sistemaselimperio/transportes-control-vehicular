import { describe, expect, it } from "vitest";
import { periodLabelLong, periodYear, reportFileName } from "./period-labels";

describe("period labels", () => {
  it("names the quincena in full", () => {
    expect(periodLabelLong("2026-08-Q1")).toBe("Quincena 1 — Agosto 2026");
    expect(periodLabelLong("2026-12-Q2")).toBe("Quincena 2 — Diciembre 2026");
  });

  it("reads the year of a key", () => {
    expect(periodYear("2025-03-Q2")).toBe(2025);
  });

  it("names the report file after the quincena", () => {
    expect(reportFileName("2026-08-Q2")).toBe("Reporte_Novedades_Quincena_2_Agosto_2026.xlsx");
    expect(reportFileName("2026-01-Q1")).toBe("Reporte_Novedades_Quincena_1_Enero_2026.xlsx");
  });
});
