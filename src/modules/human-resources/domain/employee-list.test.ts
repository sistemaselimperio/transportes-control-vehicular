import { describe, expect, it } from "vitest";
import { filterEmployees, parseEmployeeFilters, type EmployeeListRow } from "./employee-list";

const row = (patch: Partial<EmployeeListRow>): EmployeeListRow => ({
  id: "1",
  cedula: "1053344163",
  fullName: "Ana Paola Velásquez",
  companyId: "c1",
  position: "Operaria",
  hireDate: "2025-01-01",
  contractType: "indefinido",
  contractEndDate: null,
  exitDate: null,
  status: "activo",
  ...patch,
});

const rows = [
  row({ id: "1" }),
  row({ id: "2", cedula: "80123456", fullName: "Carlos Pérez", companyId: "c2", status: "retirado", exitDate: "2026-03-01" }),
  row({ id: "3", cedula: "52111222", fullName: "María Gómez", contractType: "fijo", contractEndDate: "2026-12-30" }),
];
const all = { search: "", companyId: "", status: "todos", onlyAlerts: false } as const;
const ids = (list: readonly EmployeeListRow[]) => list.map((r) => r.id);
const today = "2026-12-12";

describe("filterEmployees", () => {
  it("keeps everyone with no filter", () => {
    expect(ids(filterEmployees(rows, all, today))).toEqual(["1", "2", "3"]);
  });

  it("searches the name without accents or case, and the cédula", () => {
    expect(ids(filterEmployees(rows, { ...all, search: "velasquez" }, today))).toEqual(["1"]);
    expect(ids(filterEmployees(rows, { ...all, search: "perez carlos" }, today))).toEqual(["2"]);
    expect(ids(filterEmployees(rows, { ...all, search: "5211" }, today))).toEqual(["3"]);
  });

  it("filters by company and by status", () => {
    expect(ids(filterEmployees(rows, { ...all, companyId: "c2" }, today))).toEqual(["2"]);
    expect(ids(filterEmployees(rows, { ...all, status: "activo" }, today))).toEqual(["1", "3"]);
    expect(ids(filterEmployees(rows, { ...all, status: "retirado" }, today))).toEqual(["2"]);
  });

  it("can keep only the employees with a contract alert", () => {
    expect(ids(filterEmployees(rows, { ...all, onlyAlerts: true }, today))).toEqual(["3"]);
  });
});

describe("parseEmployeeFilters", () => {
  it("reads the query string, ignoring unknown values", () => {
    expect(parseEmployeeFilters({ q: "  ana ", empresa: "c1", estado: "retirado", alertas: "1" })).toEqual({
      search: "ana",
      companyId: "c1",
      status: "retirado",
      onlyAlerts: true,
    });
    expect(parseEmployeeFilters({ estado: "otro", alertas: "x" })).toEqual({ search: "", companyId: "", status: "todos", onlyAlerts: false });
  });

  it("shows everyone by default, as the legacy app did", () => {
    expect(parseEmployeeFilters({}).status).toBe("todos");
    expect(parseEmployeeFilters({ estado: "activo" }).status).toBe("activo");
  });

  it("takes the first value of a repeated parameter", () => {
    expect(parseEmployeeFilters({ q: ["ana", "luis"] }).search).toBe("ana");
  });
});
