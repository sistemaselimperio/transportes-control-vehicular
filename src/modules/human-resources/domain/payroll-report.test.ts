import { describe, expect, it } from "vitest";
import { buildPayrollReport, type PayrollReportInput, type ReportEmployee } from "./payroll-report";

const emp = (patch: Partial<ReportEmployee> & { id: string }): ReportEmployee => ({
  cedula: `ced-${patch.id}`,
  fullName: `Empleado ${patch.id}`,
  companyId: "c1",
  position: "Operario",
  hireDate: "2020-01-01",
  exitDate: null,
  status: "activo",
  ...patch,
});

const base = (patch: Partial<PayrollReportInput> = {}): PayrollReportInput => ({
  periodKey: "2026-08-Q1",
  companyId: "",
  status: "todos",
  today: "2026-08-20",
  holidays: new Set(),
  companies: [
    { id: "c1", name: "Imperio" },
    { id: "c2", name: "Fabian" },
  ],
  employees: [emp({ id: "a", fullName: "Ana" }), emp({ id: "b", fullName: "Beto", hireDate: "2026-08-03" }), emp({ id: "c", fullName: "Carla", companyId: "c2", status: "retirado", exitDate: "2026-08-10" })],
  incapacities: [],
  leaves: [],
  licenses: [],
  vacations: [],
  overrides: [],
  terminations: [],
  ...patch,
});

const block = (sheet: { blocks: { title?: string; rows: unknown[][] }[] }, prefix: string) => sheet.blocks.find((b) => b.title?.startsWith(prefix))!;

describe("rows", () => {
  it("keeps who worked in the period and drops who was not hired yet, had left or has no company", () => {
    const report = buildPayrollReport(
      base({
        employees: [
          emp({ id: "a", fullName: "Ana" }),
          emp({ id: "future", hireDate: "2026-09-01" }),
          emp({ id: "gone", exitDate: "2026-07-31", status: "retirado" }),
          emp({ id: "nocompany", companyId: null }),
        ],
      }),
    );
    expect(report.rows.map((r) => r.employee.id)).toEqual(["a"]);
  });

  it("narrows by company and status", () => {
    expect(buildPayrollReport(base({ companyId: "c2" })).rows.map((r) => r.employee.id)).toEqual(["c"]);
    expect(buildPayrollReport(base({ status: "retirado" })).rows.map((r) => r.employee.id)).toEqual(["c"]);
    expect(buildPayrollReport(base({ status: "activo" })).rows.map((r) => r.employee.id)).toEqual(["a", "b"]);
  });

  it("totals the days of the rows", () => {
    const report = buildPayrollReport(base({ incapacities: [{ id: "i", employeeId: "a", type: "general", startDate: "2026-08-03", endDate: "2026-08-04", certificatePath: null, notes: null }] }));
    const ana = report.rows.find((r) => r.employee.id === "a")!;
    expect(ana.row.incapacityDays).toBe(2);
    expect(ana.row.workedDays).toBe(13);
    expect(report.totals.incapacity).toBe(2);
    expect(report.totals.worked).toBe(report.rows.reduce((s, r) => s + r.row.workedDays, 0));
  });
});

describe("sheets", () => {
  it("makes one sheet per selected company, named after it", () => {
    expect(buildPayrollReport(base()).sheets.map((s) => s.name)).toEqual(["Imperio", "Fabian"]);
    expect(buildPayrollReport(base({ companyId: "c2" })).sheets.map((s) => s.name)).toEqual(["Fabian"]);
  });

  it("lays the blocks out in the order of the legacy report", () => {
    const [sheet] = buildPayrollReport(base()).sheets;
    expect(sheet.blocks.map((b) => b.title)).toEqual([
      "Imperio — Quincena 1 — Agosto 2026 (01/ago/2026 a 15/ago/2026)",
      "EMPLEADOS CON NOVEDADES EN LA QUINCENA",
      "1. INGRESOS",
      "1b. PRIMERA QUINCENA DEL EMPLEADO",
      "2. RETIROS",
      "3. PERMISO POR DESCUENTO DE VACACIONES",
      "4. PERMISO POR DESCUENTO DE DÍAS NO LABORADOS",
      "5. OTRAS NOVEDADES (INCAPACIDADES)",
      "6. DESCUENTOS ESPECIALES (AJUSTE DE DÍAS BASE)",
      "7. LICENCIAS",
      "8. VACACIONES",
      "* Licencia marcada con asterisco: no remunerada, descuenta días de la quincena.",
    ]);
  });

  it("lists a hire in the period under 1. INGRESOS and 1b, and the summary", () => {
    const [sheet] = buildPayrollReport(base()).sheets;
    expect(block(sheet, "1. INGRESOS").rows).toEqual([["ced-b", "Beto", "Imperio", "Operario", "03/ago/2026", "", 13]]);
    expect(block(sheet, "1b.").rows).toEqual([["ced-b", "Beto", "Imperio", "Operario", "Ingreso 03/ago/2026", 13, 13]]);
    expect(block(sheet, "EMPLEADOS CON NOVEDADES").rows.map((r) => r[1])).toEqual(["Beto"]);
  });

  it("does not call a long-standing employee a first quincena just because the year starts", () => {
    const report = buildPayrollReport(base({ periodKey: "2026-01-Q1", employees: [emp({ id: "a", fullName: "Ana" }), emp({ id: "n", fullName: "Nuevo", hireDate: "2026-01-05" })] }));
    expect(block(report.sheets[0], "1b.").rows.map((r) => r[1])).toEqual(["Nuevo"]);
    expect(block(report.sheets[0], "EMPLEADOS CON NOVEDADES").rows.map((r) => r[1])).toEqual(["Nuevo"]);
  });

  it("lists a retirement of the period with its type", () => {
    const report = buildPayrollReport(base({ terminations: [{ employeeId: "c", type: "renuncia", exitDate: "2026-08-10" }] }));
    expect(block(report.sheets[1], "2. RETIROS").rows).toEqual([["ced-c", "Carla", "Fabian", "Operario", "10/ago/2026 · Renuncia", "", report.rows.find((r) => r.employee.id === "c")!.row.workedDays]]);
  });

  it("splits the leaves by type and writes the days declared", () => {
    const leaves = [
      { id: "1", employeeId: "a", type: "vacaciones", startDate: "2026-08-05", endDate: "2026-08-05", days: 1, reason: "x", notes: null },
      { id: "2", employeeId: "a", type: "sin_pago", startDate: "2026-08-06", endDate: "2026-08-07", days: 2, reason: "x", notes: null },
    ];
    const [sheet] = buildPayrollReport(base({ leaves })).sheets;
    expect(block(sheet, "3.").rows).toEqual([["ced-a", "Ana", "Imperio", "Operario", "05/ago/2026", 1, 12]]);
    expect(block(sheet, "4.").rows[0]).toEqual(["ced-a", "Ana", "Imperio", "Operario", "06/ago/2026 a 07/ago/2026", 2, 12]);
  });

  it("marks the unpaid licenses with an asterisk and says whether they are paid", () => {
    const licenses = [
      { id: "1", employeeId: "a", type: "luto", startDate: "2026-08-03", endDate: "2026-08-04", days: 2, reason: "x", notes: null },
      { id: "2", employeeId: "a", type: "no_remunerada", startDate: "2026-08-10", endDate: "2026-08-11", days: 2, reason: "x", notes: null },
    ];
    const [sheet] = buildPayrollReport(base({ licenses })).sheets;
    const rows = block(sheet, "7.").rows;
    expect(rows.map((r) => [r[4], r[9]])).toEqual([
      ["Licencia por luto", "Remunerada"],
      ["Licencia no remunerada *", "Sin remuneración"],
    ]);
  });

  it("describes an incapacity with its dates, type and the days inside the quincena", () => {
    const incapacities = [{ id: "i", employeeId: "a", type: "laboral", startDate: "2026-08-12", endDate: "2026-08-20", certificatePath: null, notes: null }];
    const [sheet] = buildPayrollReport(base({ incapacities })).sheets;
    const [row] = block(sheet, "5.").rows;
    expect(row[4]).toBe("12/ago/2026 a 20/ago/2026 · Accidente laboral");
    expect(row[5]).toBe(4);
  });

  it("lists the vacation periods and the special base-day adjustments", () => {
    const vacations = [{ id: "v", employeeId: "a", year: 2026, startDate: "2026-08-03", endDate: "2026-08-07", days: 5, destination: "Cali", notes: null }];
    const overrides = [{ id: "o", employeeId: "b", periodKey: "2026-08-Q1", baseDays: 10, notes: null }];
    const [sheet] = buildPayrollReport(base({ vacations, overrides })).sheets;
    expect(block(sheet, "8.").rows[0].slice(4, 9)).toEqual(["03/ago/2026", "07/ago/2026", 5, 5, "Cali"]);
    expect(block(sheet, "6.").rows[0].slice(1, 6)).toEqual(["Beto", "Imperio", "Operario", "Quincena 1 — Agosto 2026", 10]);
  });

  it("ignores the novelties of other companies and employees not in the filter", () => {
    const incapacities = [{ id: "i", employeeId: "c", type: "general", startDate: "2026-08-03", endDate: "2026-08-04", certificatePath: null, notes: null }];
    const [imperio, fabian] = buildPayrollReport(base({ incapacities })).sheets;
    expect(block(imperio, "5.").rows).toEqual([]);
    expect(block(fabian, "5.").rows).toHaveLength(1);
  });
});
