/**
 * Contract rules, ported from the legacy HR app. Policy: a fixed term lasts 3 months and may be
 * extended by 3 months at a time up to 9 months, after which the contract becomes indefinite.
 */
import { addMonths, daysBetween, type IsoDate } from "@/modules/shared/domain/dates";

/** A fixed-term contract raises an alert this many days before it ends. */
export const CONTRACT_ALERT_DAYS = 40;
/** A scheduled exit raises an alert this many days before it. */
export const EXIT_ALERT_DAYS = 30;
export const CONTRACT_PERIOD_MONTHS = 3;
export const CONTRACT_MAX_FIXED_MONTHS = 9;

export interface ContractFields {
  /** "fijo" or "indefinido"; when missing it is inferred from the end date. */
  contractType: string | null;
  contractEndDate: IsoDate | null;
}

/** Only a fixed-term contract with an end date can expire. */
export function isFixedTerm(e: ContractFields): boolean {
  const type = e.contractType ?? (e.contractEndDate ? "fijo" : "indefinido");
  return type === "fijo" && Boolean(e.contractEndDate);
}

export function addDays(iso: IsoDate, days: number): IsoDate {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export type ContractRenewal = { kind: "prorroga"; number: number; nextEnd: IsoDate } | { kind: "indefinido" };

/** What happens at the end of a fixed term, from the months already covered since the hire date. */
export function contractRenewalStatus(e: ContractFields & { hireDate: IsoDate | null }): ContractRenewal | null {
  if (!isFixedTerm(e) || !e.hireDate || !e.contractEndDate) return null;
  const monthsCovered = Math.round(daysBetween(e.hireDate, addDays(e.contractEndDate, 1)) / 30.44);
  if (monthsCovered >= CONTRACT_MAX_FIXED_MONTHS) return { kind: "indefinido" };
  // The extension starts the day after the end, which keeps the end-of-month dates.
  const nextEnd = addDays(addMonths(addDays(e.contractEndDate, 1), CONTRACT_PERIOD_MONTHS), -1);
  return { kind: "prorroga", number: Math.max(1, Math.round(monthsCovered / CONTRACT_PERIOD_MONTHS)), nextEnd };
}

export function contractRenewalLabel(r: ContractRenewal): string {
  return r.kind === "indefinido" ? "Pasa a indefinido" : `Prórroga ${r.number} · ${CONTRACT_PERIOD_MONTHS} meses`;
}

export type ContractAlert = { kind: "contract-ending"; days: number } | { kind: "exit-scheduled"; days: number };

/** The alerts an employee raises on `today`: a contract ending soon (active employees) and a scheduled exit. */
export function contractAlerts(e: ContractFields & { status: string; exitDate: IsoDate | null }, today: IsoDate): ContractAlert[] {
  const alerts: ContractAlert[] = [];
  if (e.status === "activo" && isFixedTerm(e) && e.contractEndDate) {
    const days = daysBetween(today, e.contractEndDate);
    if (days >= 0 && days <= CONTRACT_ALERT_DAYS) alerts.push({ kind: "contract-ending", days });
  }
  if (e.exitDate) {
    const days = daysBetween(today, e.exitDate);
    if (days >= 0 && days <= EXIT_ALERT_DAYS) alerts.push({ kind: "exit-scheduled", days });
  }
  return alerts;
}

function inDays(days: number, unit = "días"): string {
  if (days === 0) return "hoy";
  if (days === 1) return "mañana";
  return `en ${days} ${unit}`;
}

export function contractAlertLabel(alert: ContractAlert): string {
  return alert.kind === "contract-ending" ? `Contrato vence ${inDays(alert.days)}` : `Sale ${inDays(alert.days)}`;
}

/** The alert in few words, for a one-line table cell. */
/** Fits a table cell: a contract ending reads just "25 d" / "Mañana" / "Hoy" (its icon says what it is); an exit says "Sale". */
export function contractAlertShortLabel(alert: ContractAlert): string {
  if (alert.kind === "exit-scheduled") return alert.days === 0 ? "Sale hoy" : `Sale ${alert.days === 1 ? "mañana" : `${alert.days} d`}`;
  if (alert.days === 0) return "Hoy";
  if (alert.days === 1) return "Mañana";
  return `${alert.days} d`;
}
