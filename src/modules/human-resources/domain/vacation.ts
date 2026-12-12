/**
 * Vacation entitlement and balances, ported exactly from the legacy HR app. Pure: holidays and
 * "today" are arguments.
 *
 * PENDING REVIEW WITH HR: the legacy entitlement formula is ceil(round(net working days x 15 / 360, 2)),
 * which gives about 12.5 days a year, not the usual 15 calendar days a year of Colombian law. The
 * owner decided to port it unchanged so the balances match the old app until HR reviews it.
 */
import { daysBetween } from "@/modules/shared/domain/dates";
import { MAX_VACATION_LEAVE_DAYS, VACATION_MIN_RESERVE, type EmploymentSpan, type EntitlementRecord, type LeaveRecord, type VacationRecord } from "./novelty";
import { workingDaysInclusive, type HolidaySet } from "./workdays";

const yearOf = (iso: string) => Number(iso.slice(0, 4));
const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * The effective range of a year for accruing vacation: it starts at the hire date in the hire year
 * and ends today (current year), at the exit date or on 31 December.
 */
export function vacationYearRange(employee: EmploymentSpan, year: number, today: string): { from: string; to: string } | null {
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const hire = employee.hireDate ?? "";
  const from = hire > yearStart ? hire : yearStart;
  let to = yearEnd;
  if (today < to) to = today;
  if (employee.exitDate && employee.exitDate < to) to = employee.exitDate;
  if (!from || from > to) return null;
  return { from, to };
}

export interface YearEntitlement {
  entitled: number;
  raw: number;
  workingDays: number;
  discounts: number;
  from: string;
  to: string;
}

/** Days of leaves that discount vacation and started in this year. */
function leaveDiscounts(leaves: readonly LeaveRecord[], year: number): number {
  return round1(leaves.filter((l) => l.type === "vacaciones" && yearOf(l.startDate) === year).reduce((s, l) => s + Number(l.days), 0));
}

/**
 * The entitlement accrued in a year: (working days x 15) / 360 rounded up. Working days exclude
 * Sundays and holidays, and the leaves that discount vacation of that year are subtracted.
 */
export function entitlementForYear(employee: EmploymentSpan, leaves: readonly LeaveRecord[], year: number, today: string, holidays: HolidaySet): YearEntitlement | null {
  const range = vacationYearRange(employee, year, today);
  if (!range) return null;
  const gross = workingDaysInclusive(range.from, range.to, holidays);
  const discounts = leaveDiscounts(leaves, year);
  const workingDays = Math.max(0, round1(gross - discounts));
  const raw = (workingDays * 15) / 360;
  return {
    entitled: Math.ceil(Math.round(raw * 100) / 100),
    raw: Math.round(raw * 100) / 100,
    workingDays,
    discounts,
    from: range.from,
    to: range.to,
  };
}

export interface VacationYearRow {
  year: number;
  entitled: number;
  /** Days taken in registered vacation periods. */
  used: number;
  /** Days of leaves that discount vacation (already subtracted from the accrual). */
  usedLeaves: number;
  usedPeriods: number;
  from: string | undefined;
  to: string | undefined;
  workingDays: number | undefined;
  /** Entitlement minus taken (can be negative). */
  availableYear: number;
  /** The current year's entitlement is automatic, not editable. */
  isCurrent: boolean;
  /** Accumulated balance when that year closes. */
  balance: number;
}

export interface VacationSummary {
  rows: VacationYearRow[];
  totalEntitled: number;
  totalUsed: number;
  available: number;
  /** Days owed by years with a negative balance (positive value). */
  owed: number;
}

export interface VacationSummaryInput {
  employee: EmploymentSpan;
  entitlements: readonly EntitlementRecord[];
  leaves: readonly LeaveRecord[];
  vacations: readonly VacationRecord[];
  today: string;
  holidays: HolidaySet;
}

/**
 * Year-by-year summary. The current year is always the automatic accrual; a past year uses its
 * stored (editable) entitlement and, with none stored, the automatic accrual as a starting point.
 */
export function buildVacationSummary(input: VacationSummaryInput): VacationSummary {
  const { employee, entitlements, leaves, vacations, today, holidays } = input;
  const currentYear = yearOf(today);
  const hireYear = employee.hireDate ? yearOf(employee.hireDate) : currentYear;
  const lastYear = employee.exitDate ? yearOf(employee.exitDate) : currentYear;
  const periodYear = (v: VacationRecord) => Number(v.year) || yearOf(v.startDate);

  const years = new Set<number>();
  for (let y = hireYear; y <= lastYear; y++) years.add(y);
  entitlements.forEach((e) => years.add(e.year));
  vacations.forEach((v) => years.add(periodYear(v)));

  let running = 0;
  const rows: VacationYearRow[] = [...years]
    .sort((a, b) => a - b)
    .map((year) => {
      const computed = entitlementForYear(employee, leaves, year, today, holidays);
      const isCurrent = year === currentYear;
      const stored = entitlements.find((e) => e.year === year);
      const entitled = isCurrent ? (computed?.entitled ?? 0) : stored ? Number(stored.entitledDays) : (computed?.entitled ?? 0);
      const usedLeaves = leaves.filter((l) => l.type === "vacaciones" && yearOf(l.startDate) === year).reduce((sum, l) => sum + Number(l.days), 0);
      const usedPeriods = vacations.filter((v) => periodYear(v) === year).reduce((sum, v) => sum + Number(v.days), 0);
      const used = round1(usedPeriods);
      running += entitled - used;
      return {
        year,
        entitled,
        used,
        usedLeaves: round1(usedLeaves),
        usedPeriods: round1(usedPeriods),
        from: computed?.from,
        to: computed?.to,
        workingDays: computed?.workingDays,
        availableYear: round1(entitled - used),
        isCurrent,
        balance: round1(running),
      };
    });

  const totalEntitled = rows.reduce((s, r) => s + r.entitled, 0);
  const totalUsed = rows.reduce((s, r) => s + r.used, 0);
  const owed = rows.reduce((s, r) => s + Math.max(0, -r.availableYear), 0);
  return { rows, totalEntitled, totalUsed, available: round1(totalEntitled - totalUsed), owed: round1(owed) };
}

export interface EntitlementRecalc {
  /** Net working days used by the formula. */
  workedDays: number;
  /** Days discounted by leaves that discount vacation. */
  discounts: number;
  raw: number;
  entitled: number;
  from?: string;
  to?: string;
  error?: string;
}

/** Recalculates the entitlement of one year, or says why it cannot. */
export function recalcEntitlement(input: { employee: EmploymentSpan; leaves: readonly LeaveRecord[]; year: number; today: string; holidays: HolidaySet }): EntitlementRecalc {
  const { employee, leaves, year, today, holidays } = input;
  const empty: EntitlementRecalc = { workedDays: 0, discounts: 0, raw: 0, entitled: 0 };
  if (!employee.hireDate) return { ...empty, error: "El empleado no tiene fecha de ingreso registrada." };
  if (daysBetween(today, employee.hireDate) > 0) return { ...empty, error: "La fecha de ingreso no puede ser futura." };

  const computed = entitlementForYear(employee, leaves, year, today, holidays);
  if (!computed) return { ...empty, error: `El empleado no tenía contrato vigente en ${year}.` };
  return { workedDays: computed.workingDays, discounts: computed.discounts, raw: computed.raw, entitled: computed.entitled, from: computed.from, to: computed.to };
}

export interface VacationLeaveCheck {
  blocked: boolean;
  message: string | null;
  level: "error" | "warning" | null;
}

/** The legal check of a leave that discounts vacation: it is blocked above the balance or 7 days, and warned below the reserve. */
export function validateVacationLeave(requestedDays: number, available: number): VacationLeaveCheck {
  if (requestedDays <= 0) return { blocked: true, message: "La duración debe ser mayor a 0 días.", level: "error" };
  if (requestedDays > available) {
    return { blocked: true, message: `Bloqueado: solo hay ${available} días disponibles y se intentan descontar ${requestedDays}.`, level: "error" };
  }
  if (requestedDays > MAX_VACATION_LEAVE_DAYS) {
    return { blocked: true, message: `Bloqueado: el máximo legal de permiso con descuento de vacaciones es ${MAX_VACATION_LEAVE_DAYS} días.`, level: "error" };
  }
  if (available - requestedDays < VACATION_MIN_RESERVE) {
    return {
      blocked: false,
      message: `Atención: quedarían ${round1(available - requestedDays)} días, menos de los ${VACATION_MIN_RESERVE} días que deben reservarse. El empleado debería solicitar pago.`,
      level: "warning",
    };
  }
  return { blocked: false, message: null, level: null };
}
