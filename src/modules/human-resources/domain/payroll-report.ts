/**
 * The payroll report of a quincena (the legacy "Reportes de nómina"): who worked, how many days, and
 * the novelties that explain the difference, one Excel sheet per company. Pure: the data and "today" are arguments.
 */
import { TERMINATION_LABELS } from "./employee";
import { fmtDate } from "./document-dates";
import { INCAPACITY_LABELS, LICENSE_LABELS, PAID_LICENSE_TYPES, type IncapacityRecord, type LeaveRecord, type LicenseRecord, type PayrollOverrideRecord, type VacationRecord } from "./novelty";
import { buildQuincenas, periodBounds, periodKeyOf, type QuincenaRow } from "./payroll";
import { periodLabelLong, periodYear } from "./period-labels";
import type { ReportStatus } from "./report-params";
import type { Cell, SheetBlock, SheetSpec } from "./sheet-blocks";
import { workingOverlapDays, type HolidaySet } from "./workdays";

export interface ReportEmployee {
  id: string;
  cedula: string;
  fullName: string;
  companyId: string | null;
  position: string | null;
  hireDate: string | null;
  exitDate: string | null;
  status: string;
}

export interface ReportTermination {
  employeeId: string;
  type: string;
  exitDate: string;
}

export interface PayrollReportInput {
  periodKey: string;
  /** Empty = every company. */
  companyId: string;
  status: ReportStatus;
  today: string;
  holidays: HolidaySet;
  companies: readonly { id: string; name: string }[];
  employees: readonly ReportEmployee[];
  incapacities: readonly IncapacityRecord[];
  leaves: readonly LeaveRecord[];
  licenses: readonly LicenseRecord[];
  vacations: readonly VacationRecord[];
  overrides: readonly PayrollOverrideRecord[];
  terminations: readonly ReportTermination[];
}

export interface ReportRow {
  employee: ReportEmployee;
  row: QuincenaRow;
  /** The quincena of the hire date: the one in which the employee is paid for the first time. */
  firstPeriodKey: string | null;
}

export interface PayrollReport {
  bounds: { start: string; end: string };
  rows: ReportRow[];
  totals: { base: number; worked: number; leave: number; incapacity: number; vacation: number };
  sheets: SheetSpec[];
}

const NOVELTY_HEADER = ["Cédula", "Nombre", "Empresa", "Cargo", "Fecha(s) de novedad", "Días", "Días trabajados"];

function dateRange(start: string, end: string): string {
  return start === end ? fmtDate(start) : `${fmtDate(start)} a ${fmtDate(end)}`;
}

const touches = (r: { startDate: string; endDate: string }, bounds: { start: string; end: string }) => r.startDate <= bounds.end && r.endDate >= bounds.start;
const byStart = (a: { startDate: string }, b: { startDate: string }) => a.startDate.localeCompare(b.startDate);

export function buildPayrollReport(input: PayrollReportInput): PayrollReport {
  const { periodKey, today, holidays } = input;
  const bounds = periodBounds(periodKey);
  const companyName = (id: string | null) => (id ? (input.companies.find((c) => c.id === id)?.name ?? "") : "");
  const selectedCompanies = input.companyId ? input.companies.filter((c) => c.id === input.companyId) : input.companies;
  const allowed = new Set(selectedCompanies.map((c) => c.id));
  const overlap = (r: { startDate: string; endDate: string }) => workingOverlapDays(r.startDate, r.endDate, bounds.start, bounds.end, holidays);

  const rows: ReportRow[] = [];
  for (const employee of input.employees) {
    if (!employee.companyId || !allowed.has(employee.companyId)) continue;
    if (input.status !== "todos" && employee.status !== input.status) continue;
    if (employee.hireDate && employee.hireDate > bounds.end) continue;
    if (employee.exitDate && employee.exitDate < bounds.start) continue;
    const mine = <T extends { employeeId: string }>(list: readonly T[]) => list.filter((r) => r.employeeId === employee.id);
    const quincena = buildQuincenas({
      employee,
      incapacities: mine(input.incapacities),
      leaves: mine(input.leaves),
      licenses: mine(input.licenses),
      vacations: mine(input.vacations),
      overrides: mine(input.overrides),
      year: periodYear(periodKey),
      holidays,
      today,
    }).find((q) => q.periodKey === periodKey);
    if (quincena) rows.push({ employee, row: quincena, firstPeriodKey: employee.hireDate ? periodKeyOf(employee.hireDate) : null });
  }

  const sum = (pick: (q: QuincenaRow) => number) => rows.reduce((total, r) => total + pick(r.row), 0);
  const totals = { base: sum((q) => q.baseDays), worked: sum((q) => q.workedDays), leave: sum((q) => q.leaveDays), incapacity: sum((q) => q.incapacityDays), vacation: sum((q) => q.vacationDays) };

  const sheets = selectedCompanies.map((company) => ({ name: company.name, blocks: companyBlocks(company.id) }));
  return { bounds, rows, totals, sheets };

  function companyBlocks(companyId: string): SheetBlock[] {
    const list = rows.filter((r) => r.employee.companyId === companyId);
    const byId = new Map(list.map((r) => [r.employee.id, r]));
    const worked = (e: ReportEmployee) => byId.get(e.id)?.row.workedDays ?? 0;
    const lead = (e: ReportEmployee): Cell[] => [e.cedula, e.fullName, companyName(e.companyId), e.position ?? ""];
    const mine = <T extends { employeeId: string }>(records: readonly T[]) => records.filter((r) => byId.has(r.employeeId));
    const who = (employeeId: string) => byId.get(employeeId)!.employee;

    const hires = list
      .filter(({ employee }) => employee.hireDate && employee.hireDate >= bounds.start && employee.hireDate <= bounds.end)
      .sort((a, b) => (a.employee.hireDate ?? "").localeCompare(b.employee.hireDate ?? ""))
      .map(({ employee }): Cell[] => [...lead(employee), fmtDate(employee.hireDate), "", worked(employee)]);

    const firstQuincena = list
      .filter(({ firstPeriodKey }) => firstPeriodKey === periodKey)
      .sort((a, b) => a.employee.fullName.localeCompare(b.employee.fullName))
      .map(({ employee, row }): Cell[] => [...lead(employee), employee.hireDate ? `Ingreso ${fmtDate(employee.hireDate)}` : periodLabelLong(periodKey), row.baseDays, worked(employee)]);

    const exits = input.terminations
      .filter((t) => byId.has(t.employeeId) && t.exitDate >= bounds.start && t.exitDate <= bounds.end)
      .sort((a, b) => a.exitDate.localeCompare(b.exitDate))
      .map((t): Cell[] => {
        const e = who(t.employeeId);
        return [...lead(e), `${fmtDate(t.exitDate)} · ${TERMINATION_LABELS[t.type] ?? t.type}`, "", worked(e)];
      });

    const leaveRows = (type: string) =>
      mine(input.leaves)
        .filter((l) => l.type === type && touches(l, bounds))
        .sort(byStart)
        .map((l): Cell[] => [...lead(who(l.employeeId)), dateRange(l.startDate, l.endDate), Number(l.days), worked(who(l.employeeId))]);

    const incapacities = mine(input.incapacities)
      .filter((i) => touches(i, bounds))
      .sort(byStart)
      .map((i): Cell[] => [...lead(who(i.employeeId)), `${dateRange(i.startDate, i.endDate)} · ${INCAPACITY_LABELS[i.type] ?? i.type}`, overlap(i), worked(who(i.employeeId))]);

    const adjustments = mine(input.overrides)
      .filter((o) => o.periodKey === periodKey)
      .map((o): Cell[] => [...lead(who(o.employeeId)), periodLabelLong(periodKey), Number(o.baseDays), worked(who(o.employeeId))]);

    const licenseRows = mine(input.licenses)
      .filter((l) => touches(l, bounds))
      .sort(byStart)
      .map((l): Cell[] => {
        const paid = PAID_LICENSE_TYPES.includes(l.type);
        return [...lead(who(l.employeeId)), `${LICENSE_LABELS[l.type] ?? l.type}${paid ? "" : " *"}`, fmtDate(l.startDate), fmtDate(l.endDate), overlap(l), Number(l.days), paid ? "Remunerada" : "Sin remuneración", worked(who(l.employeeId))];
      });

    const vacationRows = mine(input.vacations)
      .filter((v) => touches(v, bounds))
      .sort(byStart)
      .map((v): Cell[] => [...lead(who(v.employeeId)), fmtDate(v.startDate), fmtDate(v.endDate), overlap(v), Number(v.days), v.destination ?? "", worked(who(v.employeeId))]);

    // Only the employees with some novelty in the quincena.
    const withNovelty = new Set<string>();
    for (const { employee, firstPeriodKey } of list) {
      if (employee.hireDate && employee.hireDate >= bounds.start && employee.hireDate <= bounds.end) withNovelty.add(employee.id);
      if (firstPeriodKey === periodKey) withNovelty.add(employee.id);
    }
    for (const t of input.terminations) if (byId.has(t.employeeId) && t.exitDate >= bounds.start && t.exitDate <= bounds.end) withNovelty.add(t.employeeId);
    for (const r of [...mine(input.leaves), ...mine(input.incapacities), ...mine(input.licenses), ...mine(input.vacations)]) if (touches(r, bounds)) withNovelty.add(r.employeeId);
    for (const o of mine(input.overrides)) if (o.periodKey === periodKey) withNovelty.add(o.employeeId);

    const summary = list
      .filter(({ employee }) => withNovelty.has(employee.id))
      .sort((a, b) => a.employee.fullName.localeCompare(b.employee.fullName))
      .map(({ employee, row }): Cell[] => [employee.cedula, employee.fullName, companyName(employee.companyId), employee.position ?? "", row.baseDays, row.leaveDays, row.incapacityDays, row.vacationDays, row.workedDays, employee.status === "activo" ? "Activo" : "Retirado"]);

    return [
      { title: `${companyName(companyId)} — ${periodLabelLong(periodKey)} (${fmtDate(bounds.start)} a ${fmtDate(bounds.end)})`, rows: [] },
      { title: "EMPLEADOS CON NOVEDADES EN LA QUINCENA", header: ["Cédula", "Nombre", "Empresa", "Cargo", "Días base", "Permisos", "Incapacidad", "Vacaciones", "Días trabajados", "Estado"], rows: summary },
      { title: "1. INGRESOS", header: NOVELTY_HEADER, rows: hires },
      { title: "1b. PRIMERA QUINCENA DEL EMPLEADO", header: [...NOVELTY_HEADER.slice(0, 5), "Días base", "Días trabajados"], rows: firstQuincena },
      { title: "2. RETIROS", header: NOVELTY_HEADER, rows: exits },
      { title: "3. PERMISO POR DESCUENTO DE VACACIONES", header: NOVELTY_HEADER, rows: leaveRows("vacaciones") },
      { title: "4. PERMISO POR DESCUENTO DE DÍAS NO LABORADOS", header: NOVELTY_HEADER, rows: leaveRows("sin_pago") },
      { title: "5. OTRAS NOVEDADES (INCAPACIDADES)", header: NOVELTY_HEADER, rows: incapacities },
      { title: "6. DESCUENTOS ESPECIALES (AJUSTE DE DÍAS BASE)", header: [...NOVELTY_HEADER.slice(0, 5), "Días base ajustados", "Días trabajados"], rows: adjustments },
      { title: "7. LICENCIAS", header: ["Cédula", "Nombre", "Empresa", "Cargo", "Tipo de licencia", "Fecha inicio", "Fecha fin", "Días en la quincena", "Días totales", "Remuneración", "Días trabajados"], rows: licenseRows },
      { title: "8. VACACIONES", header: ["Cédula", "Nombre", "Empresa", "Cargo", "Fecha inicio", "Fecha fin", "Días en la quincena", "Días totales", "Destino", "Días trabajados"], rows: vacationRows },
      { title: "* Licencia marcada con asterisco: no remunerada, descuenta días de la quincena.", rows: [] },
    ];
  }
}
