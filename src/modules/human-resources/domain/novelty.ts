/** Shapes, labels and statuses of the employee novelties (incapacities, leaves, licenses, vacations) and their payroll data. */
import type { IsoDate } from "@/modules/shared/domain/dates";

export const INCAPACITY_TYPES = ["general", "laboral"] as const;
export const LEAVE_TYPES = ["sin_pago", "vacaciones"] as const;
export const LICENSE_TYPES = ["maternidad", "paternidad", "luto", "calamidad", "no_remunerada"] as const;

export type IncapacityType = (typeof INCAPACITY_TYPES)[number];
export type LeaveType = (typeof LEAVE_TYPES)[number];
export type LicenseType = (typeof LICENSE_TYPES)[number];

export const INCAPACITY_LABELS: Record<string, string> = {
  general: "Incapacidad general",
  laboral: "Accidente laboral",
};

export const LEAVE_LABELS: Record<string, string> = {
  sin_pago: "Permiso sin pago",
  vacaciones: "Permiso con descuento de vacaciones",
};

export const LICENSE_LABELS: Record<string, string> = {
  maternidad: "Licencia de maternidad",
  paternidad: "Licencia de paternidad",
  luto: "Licencia por luto",
  calamidad: "Calamidad doméstica",
  no_remunerada: "Licencia no remunerada",
};

/** Paid licenses: they do not deduct days from the quincena. */
export const PAID_LICENSE_TYPES: readonly string[] = ["maternidad", "paternidad", "luto", "calamidad"];

/** Legal days suggested per license type (Colombia). */
export const LICENSE_DEFAULT_DAYS: Record<string, number | null> = {
  maternidad: 126,
  paternidad: 14,
  luto: null,
  calamidad: null,
  no_remunerada: null,
};

/** A leave that discounts vacation can be at most this many days. */
export const MAX_VACATION_LEAVE_DAYS = 7;
/** Days that should stay reserved after a leave that discounts vacation. */
export const VACATION_MIN_RESERVE = 7;

export interface IncapacityValues {
  type: IncapacityType;
  startDate: IsoDate;
  endDate: IsoDate;
  notes: string | null;
}

export interface IncapacityRecord {
  id: string;
  employeeId: string;
  type: string;
  startDate: IsoDate;
  endDate: IsoDate;
  /** Object path of the certificate in storage, when one is attached. */
  certificatePath: string | null;
  notes: string | null;
}

export interface LeaveValues {
  type: LeaveType;
  startDate: IsoDate;
  endDate: IsoDate;
  /** Days to deduct; blank in the form means the whole range. */
  days: number | null;
  reason: string;
  notes: string | null;
}

export interface LeaveRecord {
  id: string;
  employeeId: string;
  type: string;
  startDate: IsoDate;
  endDate: IsoDate;
  days: number;
  reason: string;
  notes: string | null;
}

export interface LicenseValues {
  type: LicenseType;
  startDate: IsoDate;
  endDate: IsoDate;
  reason: string;
  notes: string | null;
}

export interface LicenseRecord {
  id: string;
  employeeId: string;
  type: string;
  startDate: IsoDate;
  endDate: IsoDate;
  days: number;
  reason: string;
  notes: string | null;
}

export interface VacationValues {
  startDate: IsoDate;
  endDate: IsoDate;
  destination: string | null;
  notes: string | null;
  /** The person accepted a period longer than the available balance. */
  confirmExcess: boolean;
}

export interface VacationRecord {
  id: string;
  employeeId: string;
  year: number;
  startDate: IsoDate;
  endDate: IsoDate;
  days: number;
  destination: string | null;
  notes: string | null;
}

export interface EntitlementRecord {
  id: string;
  employeeId: string;
  year: number;
  entitledDays: number;
}

export interface PayrollOverrideRecord {
  id: string;
  employeeId: string;
  periodKey: string;
  baseDays: number;
  notes: string | null;
}

export interface HolidayRecord {
  date: IsoDate;
  name: string;
  year: number;
  source: string;
}

/** The two dates of an employee that the calculations need. */
export interface EmploymentSpan {
  hireDate: IsoDate | null;
  exitDate: IsoDate | null;
}

export function incapacityStatus(inc: { startDate: IsoDate; endDate: IsoDate }, today: IsoDate): "Programada" | "Activa" | "Finalizada" {
  if (inc.startDate > today) return "Programada";
  return inc.endDate >= today ? "Activa" : "Finalizada";
}

export function licenseStatus(license: { startDate: IsoDate; endDate: IsoDate }, today: IsoDate): "Próxima" | "Activa" | "Finalizada" {
  if (license.startDate > today) return "Próxima";
  if (license.endDate < today) return "Finalizada";
  return "Activa";
}

export function vacationStatus(v: { startDate: IsoDate; endDate: IsoDate }, today: IsoDate): "Programada" | "En curso" | "Finalizada" {
  if (v.startDate > today) return "Programada";
  if (v.endDate < today) return "Finalizada";
  return "En curso";
}
