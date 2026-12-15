/** Pure helpers of the employee file: its tabs, blank-field formatting and newest-first ordering. */

export const EMPLOYEE_TABS = ["datos", "quincenas", "incapacidades", "permisos", "vacaciones", "licencias", "retiros"] as const;
export type EmployeeTab = (typeof EMPLOYEE_TABS)[number];

export const EMPLOYEE_TAB_LABELS: Record<EmployeeTab, string> = {
  datos: "Datos",
  quincenas: "Quincenas",
  incapacidades: "Incapacidades",
  permisos: "Permisos",
  vacaciones: "Vacaciones",
  licencias: "Licencias",
  retiros: "Retiros",
};

export const EMPTY_FIELD = "—";

/** The tab named by `?tab=`; anything missing or unknown opens "Datos". */
export function parseEmployeeTab(raw: string | string[] | undefined): EmployeeTab {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return (EMPLOYEE_TABS as readonly string[]).includes(value ?? "") ? (value as EmployeeTab) : "datos";
}

/** A field value for display: trimmed, or a dash when blank (empty fields stay visible). */
export function fieldValue(value: string | null | undefined): string {
  const text = value?.trim();
  return text ? text : EMPTY_FIELD;
}

/** Free text on a single line (line breaks and repeated spaces collapsed), or a dash. */
export function oneLine(value: string | null | undefined): string {
  return fieldValue(value?.replace(/\s+/g, " "));
}

/** A copy ordered by ISO date, newest first; equal dates keep their order. */
export function sortNewestFirst<T>(rows: readonly T[], date: (row: T) => string): T[] {
  return [...rows].sort((a, b) => date(b).localeCompare(date(a)));
}
