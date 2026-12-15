import { describe, expect, it } from "vitest";
import { buildDashboard, type DashboardEmployee, type DashboardInput } from "./dashboard";

const emp = (patch: Partial<DashboardEmployee> & { id: string }): DashboardEmployee => ({
  fullName: `Empleado ${patch.id}`,
  cedula: `ced-${patch.id}`,
  position: "Operario",
  companyId: "c1",
  hireDate: "2020-01-01",
  contractType: "indefinido",
  contractEndDate: null,
  contractNote: null,
  exitDate: null,
  status: "activo",
  ...patch,
});

const TODAY = "2026-08-20";

const input = (patch: Partial<DashboardInput> = {}): DashboardInput => ({
  today: TODAY,
  employees: [],
  incapacities: [],
  vacations: [],
  ...patch,
});

const range = (employeeId: string, startDate: string, endDate: string, extra: object = {}) => ({ id: `${employeeId}-${startDate}`, employeeId, startDate, endDate, type: "general", certificatePath: null, notes: null, ...extra });

describe("counts", () => {
  it("counts active and retired employees", () => {
    const d = buildDashboard(input({ employees: [emp({ id: "a" }), emp({ id: "b", status: "retirado" }), emp({ id: "c" })] }));
    expect(d.active).toBe(2);
    expect(d.retired).toBe(1);
  });
});

describe("contracts about to end", () => {
  const fixed = (id: string, end: string, patch: Partial<DashboardEmployee> = {}) => emp({ id, contractType: "fijo", contractEndDate: end, hireDate: "2026-05-21", ...patch });

  it("lists active fixed-term contracts ending within 40 days, soonest first", () => {
    const d = buildDashboard(input({ employees: [fixed("late", "2026-09-29"), fixed("soon", "2026-08-25"), fixed("far", "2026-09-30"), fixed("past", "2026-08-19"), fixed("today", TODAY)] }));
    expect(d.expiring.map((r) => [r.employee.id, r.days])).toEqual([["today", 0], ["soon", 5], ["late", 40]]);
  });

  it("leaves out retired employees and indefinite contracts", () => {
    const d = buildDashboard(input({ employees: [fixed("r", "2026-08-25", { status: "retirado" }), emp({ id: "i", contractEndDate: "2026-08-25" })] }));
    expect(d.expiring).toEqual([]);
  });

  it("says what the renewal is", () => {
    const [row] = buildDashboard(input({ employees: [fixed("a", "2026-08-20")] })).expiring;
    expect(row.renewal).toEqual({ kind: "prorroga", number: 1, nextEnd: "2026-11-20" });
  });
});

describe("incapacities and vacations today", () => {
  it("lists the incapacities that cover today, with their employee, ending soonest first", () => {
    const d = buildDashboard(
      input({
        employees: [emp({ id: "a" }), emp({ id: "b" })],
        incapacities: [range("a", "2026-08-10", "2026-08-30"), range("b", "2026-08-20", "2026-08-21"), range("a", "2026-08-21", "2026-08-22"), range("ghost", "2026-08-19", "2026-08-21")],
      }),
    );
    expect(d.activeIncapacities.map((r) => r.employee.id)).toEqual(["b", "a"]);
  });

  it("lists who is on vacation today and counts the scheduled ones", () => {
    const vac = (employeeId: string, startDate: string, endDate: string) => ({ id: `${employeeId}${startDate}`, employeeId, year: 2026, startDate, endDate, days: 5, destination: null, notes: null });
    const d = buildDashboard(input({ employees: [emp({ id: "a" }), emp({ id: "b" })], vacations: [vac("b", "2026-08-18", "2026-08-24"), vac("a", "2026-08-10", "2026-08-20"), vac("a", "2026-09-01", "2026-09-05"), vac("ghost", "2026-08-20", "2026-08-20")] }));
    expect(d.vacationsToday.map((r) => r.employee.id)).toEqual(["a", "b"]);
    expect(d.vacationsUpcoming).toBe(1);
  });
});

describe("hires of the quincena", () => {
  it("lists the active employees hired in the current quincena, oldest first", () => {
    const d = buildDashboard(input({ employees: [emp({ id: "a", hireDate: "2026-08-18" }), emp({ id: "b", hireDate: "2026-08-16" }), emp({ id: "c", hireDate: "2026-08-15" }), emp({ id: "d", hireDate: "2026-08-17", status: "retirado" })] }));
    expect(d.quincena).toMatchObject({ key: "2026-08-Q2", start: "2026-08-16", end: "2026-08-31", label: "Quincena 2 — Agosto 2026" });
    expect(d.currentHires.map((e) => e.id)).toEqual(["b", "a"]);
  });
});
