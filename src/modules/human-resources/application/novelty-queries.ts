/**
 * Reads of the novelties. Never cached: every read re-checks the `hasHumanResources` flag of the
 * session user. The calculations (quincenas, vacation balances) run here, on the server, with the
 * holidays read from the database on each request.
 */
import { requireHumanResources } from "@/lib/session";
import { todayInBogota } from "@/modules/shared/domain/dates";
import { matchesQuery } from "@/modules/shared/domain/search-key";
import type { CompanyOption, TerminationRecord } from "../domain/employee";
import type { EmployeeListRow } from "../domain/employee-list";
import { holidayYearsMissing } from "../domain/holidays";
import type { NoveltyFilters } from "../domain/novelty-filters";
import { monthBounds } from "../domain/novelty-filters";
import type { IncapacityRecord, LeaveRecord, LicenseRecord, VacationRecord } from "../domain/novelty";
import { buildQuincenas, type QuincenaRow } from "../domain/payroll";
import { buildVacationSummary, type VacationSummary } from "../domain/vacation";
import { workingDaysInclusive } from "../domain/workdays";
import { loadAllTerminations, loadCompanies, loadEmployeeList } from "../infrastructure/hr-repository";
import {
  loadEntitlements,
  loadEmploymentSpan,
  loadHolidays,
  loadIncapacities,
  loadLeaves,
  loadLicenses,
  loadPayrollOverrides,
  loadVacations,
} from "../infrastructure/novelty-repository";

export interface EmployeeNoveltiesView {
  employeeId: string;
  year: number;
  today: string;
  quincenas: QuincenaRow[];
  incapacities: IncapacityRecord[];
  leaves: LeaveRecord[];
  licenses: LicenseRecord[];
  vacations: VacationRecord[];
  vacationSummary: VacationSummary;
  /**
   * The balance a leave that discounts vacation is checked against. As in the legacy app it ignores
   * the registered vacation periods, so it can differ from `vacationSummary.available`.
   */
  leaveVacationBalance: number;
  /** Holiday dates, so the forms can show the working days of a range as it is typed. */
  holidayDates: string[];
  /** The current and next years when no holiday is stored for them (the day counts would be wrong). */
  missingHolidayYears: number[];
}

/** The novelties of one employee with the quincena table of a year and the vacation balances; null when the employee does not exist. */
export async function getEmployeeNovelties(employeeId: string, year: number): Promise<EmployeeNoveltiesView | null> {
  await requireHumanResources();
  const span = await loadEmploymentSpan(employeeId);
  if (!span) return null;
  const scope = { employeeId };
  const [holidayRecords, incapacities, leaves, licenses, vacations, entitlements, overrides] = await Promise.all([
    loadHolidays(),
    loadIncapacities(scope),
    loadLeaves(scope),
    loadLicenses(scope),
    loadVacations(scope),
    loadEntitlements(employeeId),
    loadPayrollOverrides(employeeId),
  ]);
  const today = todayInBogota();
  const holidays = new Set(holidayRecords.map((h) => h.date));
  return {
    employeeId,
    year,
    today,
    quincenas: buildQuincenas({ employee: span, incapacities, leaves, licenses, vacations, overrides, year, holidays, today }),
    incapacities,
    leaves,
    licenses,
    vacations,
    vacationSummary: buildVacationSummary({ employee: span, entitlements, leaves, vacations, today, holidays }),
    leaveVacationBalance: buildVacationSummary({ employee: span, entitlements, leaves, vacations: [], today, holidays }).available,
    holidayDates: holidayRecords.map((h) => h.date),
    missingHolidayYears: holidayYearsMissing(holidayRecords, today),
  };
}

export interface NoveltiesOverview {
  filters: NoveltyFilters;
  today: string;
  companies: CompanyOption[];
  /** Every employee, for the pickers of the forms. */
  employees: EmployeeListRow[];
  incapacities: Array<IncapacityRecord & { days: number }>;
  leaves: LeaveRecord[];
  vacations: VacationRecord[];
  licenses: LicenseRecord[];
  terminations: TerminationRecord[];
  /** Employees hired in the month. */
  hires: EmployeeListRow[];
  holidayDates: string[];
  missingHolidayYears: number[];
}

/** The history of novelties of every employee for a month (or all of it), narrowed by search and company. */
export async function getNoveltiesOverview(filters: NoveltyFilters): Promise<NoveltiesOverview> {
  await requireHumanResources();
  const range = filters.month ? monthBounds(filters.month) : undefined;
  const scope = range ? { overlapping: range } : {};
  const [companies, employees, holidayRecords, incapacities, leaves, vacations, licenses, terminations] = await Promise.all([
    loadCompanies(),
    loadEmployeeList(),
    loadHolidays(),
    loadIncapacities(scope),
    loadLeaves(scope),
    loadVacations(scope),
    loadLicenses(scope),
    loadAllTerminations(range),
  ]);

  const matching = new Map(employees.filter((e) => matchesQuery([e.fullName, e.cedula], filters.search) && (!filters.companyId || e.companyId === filters.companyId)).map((e) => [e.id, e]));
  const mine = <T extends { employeeId: string }>(rows: T[]) => rows.filter((r) => matching.has(r.employeeId));
  const holidays = new Set(holidayRecords.map((h) => h.date));
  const today = todayInBogota();
  const hires = [...matching.values()]
    .filter((e) => e.hireDate && (!range || (e.hireDate >= range.from && e.hireDate <= range.to)))
    .sort((a, b) => (b.hireDate ?? "").localeCompare(a.hireDate ?? ""));

  return {
    filters,
    today,
    companies,
    employees,
    incapacities: mine(incapacities).map((i) => ({ ...i, days: workingDaysInclusive(i.startDate, i.endDate, holidays) })),
    leaves: mine(leaves),
    vacations: mine(vacations),
    licenses: mine(licenses),
    terminations: mine(terminations),
    hires,
    holidayDates: holidayRecords.map((h) => h.date),
    missingHolidayYears: holidayYearsMissing(holidayRecords, today),
  };
}
