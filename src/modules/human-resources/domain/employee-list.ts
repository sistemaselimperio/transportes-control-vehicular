/** The employee list: what a row carries and how the screen's filters narrow it. */
import { matchesQuery } from "@/modules/shared/domain/search-key";
import type { IsoDate } from "@/modules/shared/domain/dates";
import { contractAlerts } from "./contract";

export interface EmployeeListRow {
  id: string;
  cedula: string;
  fullName: string;
  companyId: string | null;
  position: string | null;
  hireDate: IsoDate | null;
  contractType: string;
  contractEndDate: IsoDate | null;
  exitDate: IsoDate | null;
  status: string;
}

export type StatusFilter = "activo" | "retirado" | "todos";

export interface EmployeeFilters {
  search: string;
  /** Empty = every company. */
  companyId: string;
  status: StatusFilter;
  /** Only the employees with a contract or exit alert. */
  onlyAlerts: boolean;
}

export function filterEmployees(rows: readonly EmployeeListRow[], filters: EmployeeFilters, today: IsoDate): EmployeeListRow[] {
  return rows.filter((r) => {
    if (!matchesQuery([r.fullName, r.cedula], filters.search)) return false;
    if (filters.companyId && r.companyId !== filters.companyId) return false;
    if (filters.status !== "todos" && r.status !== filters.status) return false;
    if (filters.onlyAlerts && contractAlerts(r, today).length === 0) return false;
    return true;
  });
}

type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

/** The filters of a query string (`q`, `empresa`, `estado`, `alertas`); unknown values fall back to "no filter". */
export function parseEmployeeFilters(params: RawParams): EmployeeFilters {
  const status = first(params.estado);
  return {
    search: first(params.q).trim(),
    companyId: first(params.empresa),
    status: status === "activo" || status === "retirado" ? status : "todos",
    onlyAlerts: first(params.alertas) === "1",
  };
}
