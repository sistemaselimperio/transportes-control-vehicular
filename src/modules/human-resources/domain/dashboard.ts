/**
 * What the human-resources dashboard shows (the legacy "Principal"): counts and the alerts that need
 * attention today. Pure: the rows and "today" are arguments, so the page and the tests share it.
 */
import { daysBetween } from "@/modules/shared/domain/dates";
import { CONTRACT_ALERT_DAYS, contractRenewalStatus, isFixedTerm, type ContractRenewal } from "./contract";
import type { IncapacityRecord, VacationRecord } from "./novelty";
import { periodBounds, periodKeyOf } from "./payroll";
import { periodLabelLong } from "./period-labels";

export interface DashboardEmployee {
  id: string;
  fullName: string;
  cedula: string;
  position: string | null;
  companyId: string | null;
  hireDate: string | null;
  contractType: string;
  contractEndDate: string | null;
  contractNote: string | null;
  exitDate: string | null;
  status: string;
}

export interface DashboardInput {
  today: string;
  employees: readonly DashboardEmployee[];
  incapacities: readonly IncapacityRecord[];
  vacations: readonly VacationRecord[];
}

export interface Dashboard {
  active: number;
  retired: number;
  expiring: { employee: DashboardEmployee; days: number; renewal: ContractRenewal | null }[];
  activeIncapacities: { employee: DashboardEmployee; incapacity: IncapacityRecord }[];
  vacationsToday: { employee: DashboardEmployee; vacation: VacationRecord }[];
  vacationsUpcoming: number;
  quincena: { key: string; start: string; end: string; label: string };
  currentHires: DashboardEmployee[];
}

const covers = (r: { startDate: string; endDate: string }, day: string) => r.startDate <= day && r.endDate >= day;

export function buildDashboard(input: DashboardInput): Dashboard {
  const { today, employees } = input;
  const byId = new Map(employees.map((e) => [e.id, e]));
  const active = employees.filter((e) => e.status === "activo").length;

  const expiring = employees
    .filter((e) => e.status === "activo" && isFixedTerm(e))
    .map((employee) => ({ employee, days: daysBetween(today, employee.contractEndDate as string) }))
    .filter((r) => r.days >= 0 && r.days <= CONTRACT_ALERT_DAYS)
    .sort((a, b) => a.days - b.days)
    .map((r) => ({ ...r, renewal: contractRenewalStatus(r.employee) }));

  const activeIncapacities = input.incapacities
    .filter((i) => covers(i, today))
    .flatMap((incapacity) => {
      const employee = byId.get(incapacity.employeeId);
      return employee ? [{ employee, incapacity }] : [];
    })
    .sort((a, b) => a.incapacity.endDate.localeCompare(b.incapacity.endDate));

  const vacationsToday = input.vacations
    .filter((v) => covers(v, today))
    .flatMap((vacation) => {
      const employee = byId.get(vacation.employeeId);
      return employee ? [{ employee, vacation }] : [];
    })
    .sort((a, b) => a.vacation.startDate.localeCompare(b.vacation.startDate));

  const key = periodKeyOf(today);
  const { start, end } = periodBounds(key);
  const currentHires = employees
    .filter((e) => e.status === "activo" && e.hireDate && e.hireDate >= start && e.hireDate <= end)
    .sort((a, b) => (a.hireDate ?? "").localeCompare(b.hireDate ?? ""));

  return {
    active,
    retired: employees.length - active,
    expiring,
    activeIncapacities,
    vacationsToday,
    vacationsUpcoming: input.vacations.filter((v) => v.startDate > today).length,
    quincena: { key, start, end, label: periodLabelLong(key) },
    currentHires,
  };
}
