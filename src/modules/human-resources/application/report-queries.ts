/**
 * Reads of the payroll report and of the employee exports. Never cached: every read re-checks the
 * `hasHumanResources` flag. Shared by the report page and the Excel route handlers, so what the
 * screen previews is what the file contains.
 */
import { requireHumanResources } from "@/lib/session";
import { todayInBogota } from "@/modules/shared/domain/dates";
import type { CompanyOption } from "../domain/employee";
import { baseSheet, employeeSheet, selectionSheet } from "../domain/employee-export";
import { filterEmployees, type EmployeeFilters } from "../domain/employee-list";
import { buildPayrollReport, type PayrollReport } from "../domain/payroll-report";
import { periodBounds } from "../domain/payroll";
import type { ReportParams } from "../domain/report-params";
import { reportPeriodOptions } from "../domain/report-params";
import type { SheetSpec } from "../domain/sheet-blocks";
import { loadAllTerminations, loadCompanies, loadEmployee, loadEmployeeList } from "../infrastructure/hr-repository";
import { loadHolidays, loadIncapacities, loadLeaves, loadLicenses, loadPayrollOverridesOfPeriod, loadVacations } from "../infrastructure/novelty-repository";
import { loadExportRows } from "../infrastructure/report-repository";
import { getEmployeeNovelties } from "./novelty-queries";

export interface ReportView {
  params: ReportParams;
  today: string;
  periodOptions: string[];
  companies: CompanyOption[];
  report: PayrollReport;
}

/** The report of a quincena: only the novelties that touch it are read. */
export async function getPayrollReport(params: ReportParams): Promise<ReportView> {
  await requireHumanResources();
  const bounds = periodBounds(params.periodKey);
  const scope = { overlapping: { from: bounds.start, to: bounds.end } };
  const [companies, employees, holidayRecords, incapacities, leaves, licenses, vacations, overrides, terminations] = await Promise.all([
    loadCompanies(),
    loadEmployeeList(),
    loadHolidays(),
    loadIncapacities(scope),
    loadLeaves(scope),
    loadLicenses(scope),
    loadVacations(scope),
    loadPayrollOverridesOfPeriod(params.periodKey),
    loadAllTerminations({ from: bounds.start, to: bounds.end }),
  ]);
  const today = todayInBogota();
  const report = buildPayrollReport({
    ...params,
    today,
    holidays: new Set(holidayRecords.map((h) => h.date)),
    companies,
    employees,
    incapacities,
    leaves,
    licenses,
    vacations,
    overrides,
    terminations,
  });
  return { params, today, periodOptions: reportPeriodOptions(today), companies, report };
}

/** The sheets of the Excel report of a quincena. */
export async function getPayrollReportSheets(params: ReportParams): Promise<SheetSpec[]> {
  return (await getPayrollReport(params)).report.sheets;
}

/** "Exportar datos a Excel": every employee. */
export async function getEmployeeBaseSheets(): Promise<SheetSpec[]> {
  await requireHumanResources();
  const [rows, companies] = await Promise.all([loadExportRows(), loadCompanies()]);
  return baseSheet(rows, companies);
}

/** "Exportar" of the employee list: the employees the filters leave. */
export async function getEmployeeSelectionSheets(filters: EmployeeFilters): Promise<SheetSpec[]> {
  await requireHumanResources();
  const [all, companies] = await Promise.all([loadEmployeeList(), loadCompanies()]);
  return selectionSheet(filterEmployees(all, filters, todayInBogota()), companies);
}

/** The personal sheet of one employee with the quincenas of a year; null when the employee does not exist. */
export async function getEmployeeSheet(employeeId: string, year: number): Promise<{ cedula: string; sheets: SheetSpec[] } | null> {
  await requireHumanResources();
  const [employee, novelties] = await Promise.all([loadEmployee(employeeId), getEmployeeNovelties(employeeId, year)]);
  if (!employee || !novelties) return null;
  return {
    cedula: employee.cedula,
    sheets: [
      employeeSheet({
        employee,
        year,
        quincenas: novelties.quincenas,
        vacationRows: novelties.vacationSummary.rows,
      }),
    ],
  };
}
