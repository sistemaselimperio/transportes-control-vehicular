/**
 * Quincenas (half-month payroll periods), ported exactly from the legacy HR app: the base days of a
 * period (15 by default, prorated in the hire and exit periods) minus the days lost to leaves,
 * incapacities, vacations and unpaid licenses. Pure: the holidays and "today" are arguments.
 */
import { daysBetween } from "@/modules/shared/domain/dates";
import {
  PAID_LICENSE_TYPES,
  type EmploymentSpan,
  type IncapacityRecord,
  type LeaveRecord,
  type LicenseRecord,
  type PayrollOverrideRecord,
  type VacationRecord,
} from "./novelty";
import { workingDaysInclusive, workingOverlapDays, type HolidaySet } from "./workdays";

const MONTHS_SHORT = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

/** The base of a full quincena in Colombian payroll: 15 days, whatever the month length. */
const NOMINAL_BASE_DAYS = 15;

/** Stable key of a quincena: "2026-08-Q1" (days 1-15) or "2026-08-Q2" (16-end). */
export function periodKeyOf(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${y}-${m}-${Number(d) <= 15 ? "Q1" : "Q2"}`;
}

function splitKey(key: string): { y: string; m: string; half: string } {
  const parts = key.split("-");
  return { y: parts[0] ?? "1970", m: parts[1] ?? "01", half: parts[2] ?? "Q1" };
}

export function periodBounds(key: string): { start: string; end: string } {
  const { y, m, half } = splitKey(key);
  if (half === "Q1") return { start: `${y}-${m}-01`, end: `${y}-${m}-15` };
  const last = new Date(Date.UTC(Number(y), Number(m), 0)).getUTCDate();
  return { start: `${y}-${m}-16`, end: `${y}-${m}-${last}` };
}

/** "Q1 Ago 2026" */
export function periodLabel(key: string): string {
  const { y, m, half } = splitKey(key);
  return `${half} ${MONTHS_SHORT[Number(m) - 1] ?? ""} ${y}`;
}

export function periodKeysOfYear(year: number): string[] {
  const keys: string[] = [];
  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, "0");
    keys.push(`${year}-${mm}-Q1`, `${year}-${mm}-Q2`);
  }
  return keys;
}

/** A period key is "YYYY-MM-Q1" or "YYYY-MM-Q2". */
export function isPeriodKey(key: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])-Q[12]$/.test(key);
}

function calendarDaysInclusive(startISO: string, endISO: string): number {
  return Math.max(0, daysBetween(startISO, endISO) + 1);
}

/** The base days of a quincena for an employee: 15, prorated by calendar days in the hire and exit periods. */
export function defaultBaseDays(employee: EmploymentSpan, periodKey: string): number {
  const { start, end } = periodBounds(periodKey);
  const hire = employee.hireDate ?? "";
  const effStart = hire > start ? hire : start;
  const effEnd = employee.exitDate && employee.exitDate < end ? employee.exitDate : end;
  if (effStart > effEnd) return 0;
  const real = calendarDaysInclusive(effStart, effEnd);
  const full = calendarDaysInclusive(start, end);
  return Math.min(NOMINAL_BASE_DAYS, Math.round((real / full) * NOMINAL_BASE_DAYS * 10) / 10);
}

export interface QuincenaRow {
  periodKey: string;
  label: string;
  start: string;
  end: string;
  baseDays: number;
  baseDaysOverridden: boolean;
  leaveDays: number;
  incapacityDays: number;
  vacationDays: number;
  /** Paid license days in the quincena (they do not deduct). */
  paidLicenseDays: number;
  /** Unpaid license days in the quincena (they deduct). */
  unpaidLicenseDays: number;
  workedDays: number;
  notes: string | null;
}

export interface QuincenaInput {
  employee: EmploymentSpan;
  incapacities: readonly IncapacityRecord[];
  leaves: readonly LeaveRecord[];
  licenses: readonly LicenseRecord[];
  vacations: readonly VacationRecord[];
  overrides: readonly PayrollOverrideRecord[];
  year: number;
  holidays: HolidaySet;
  today: string;
}

/** The quincenas of a year that have started, with the days each novelty deducts. */
export function buildQuincenas(input: QuincenaInput): QuincenaRow[] {
  const { employee, incapacities, leaves, licenses, vacations, overrides, year, holidays, today } = input;
  const overrideMap = new Map(overrides.map((o) => [o.periodKey, o]));
  const hire = employee.hireDate ?? "";

  return periodKeysOfYear(year)
    .filter((key) => {
      const { start, end } = periodBounds(key);
      if (end < hire) return false;
      if (employee.exitDate && start > employee.exitDate) return false;
      if (start > today) return false;
      return true;
    })
    .map((key) => {
      const { start, end } = periodBounds(key);
      const ov = overrideMap.get(key);

      let incapacityDays = 0;
      for (const inc of incapacities) incapacityDays += workingOverlapDays(inc.startDate, inc.endDate, start, end, holidays);

      let leaveDays = 0;
      let vacationDays = 0;
      for (const lv of leaves) {
        const d = workingOverlapDays(lv.startDate, lv.endDate, start, end, holidays);
        if (d === 0) continue;
        // A leave that fits whole in the quincena keeps its declared days (this allows half days);
        // a leave split between quincenas is counted by overlap.
        const spanned = workingDaysInclusive(lv.startDate, lv.endDate, holidays);
        const value = d === spanned ? Number(lv.days) : d;
        if (lv.type === "vacaciones") vacationDays += value;
        else leaveDays += value;
      }

      // Vacation periods deduct days from the quincena.
      for (const vac of vacations) vacationDays += workingOverlapDays(vac.startDate, vac.endDate, start, end, holidays);

      // Paid licenses do not deduct; the unpaid one does.
      let paidLicenseDays = 0;
      let unpaidLicenseDays = 0;
      for (const lic of licenses) {
        const d = workingOverlapDays(lic.startDate, lic.endDate, start, end, holidays);
        if (d === 0) continue;
        if (PAID_LICENSE_TYPES.includes(lic.type)) paidLicenseDays += d;
        else unpaidLicenseDays += d;
      }

      const baseDays = ov ? Number(ov.baseDays) : defaultBaseDays(employee, key);
      const workedDays = Math.max(0, Math.round((baseDays - leaveDays - incapacityDays - vacationDays - unpaidLicenseDays) * 10) / 10);

      return {
        periodKey: key,
        label: periodLabel(key),
        start,
        end,
        baseDays,
        baseDaysOverridden: Boolean(ov),
        leaveDays,
        incapacityDays,
        vacationDays,
        paidLicenseDays,
        unpaidLicenseDays,
        workedDays,
        notes: ov?.notes ?? null,
      };
    });
}
