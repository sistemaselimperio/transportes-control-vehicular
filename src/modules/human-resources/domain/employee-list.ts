/** The employee list: what a row carries and how the screen's filters narrow it. */
import { matchesQuery } from "@/modules/shared/domain/search-key";
import { formatDisplayDate, type IsoDate } from "@/modules/shared/domain/dates";
import { contractAlerts, isFixedTerm } from "./contract";

export interface EmployeeListRow {
  id: string;
  cedula: string;
  fullName: string;
  companyId: string | null;
  position: string | null;
  hireDate: IsoDate | null;
  contractStartDate: IsoDate | null;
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

/** The filters of a query string (`q`, `empresa`, `estado`, `alertas`); only the active employees unless `estado` says otherwise. */
export function parseEmployeeFilters(params: RawParams): EmployeeFilters {
  const status = first(params.estado);
  return {
    search: first(params.q).trim(),
    companyId: first(params.empresa),
    status: status === "retirado" || status === "todos" ? status : "activo",
    onlyAlerts: first(params.alertas) === "1",
  };
}

/** The query string of the filters (empty for the defaults); the list and the export route both read it back with `parseEmployeeFilters`. */
export function employeeFiltersQuery(filters: EmployeeFilters): string {
  const params = new URLSearchParams();
  if (filters.search) params.set("q", filters.search);
  if (filters.companyId) params.set("empresa", filters.companyId);
  if (filters.status !== "activo") params.set("estado", filters.status);
  if (filters.onlyAlerts) params.set("alertas", "1");
  return params.toString();
}

/** The contract in one word: the end date of a fixed term ("Fijo" when it has none), or "Indefinido". */
export function contractSummary(row: Pick<EmployeeListRow, "contractType" | "contractEndDate">): string {
  if (isFixedTerm(row)) return formatDisplayDate(row.contractEndDate);
  return row.contractType === "fijo" ? "Fijo" : "Indefinido";
}
