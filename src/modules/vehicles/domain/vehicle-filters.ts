import type { AlertStatus, VehicleStatus } from "@/modules/alerts/domain/alert-status";
import { classNeedsCapacity } from "./capacity";
import { titleCase } from "@/modules/shared/domain/title-case";
import type { OwnerGroup } from "./vehicle-row";

export interface FilterableRow {
  plate: string;
  className: string;
  ownerName: string | null;
  ownerGroup: OwnerGroup | null;
  driverName: string | null;
  vehicleStatus: VehicleStatus;
  overall: AlertStatus;
  /** Cargo capacity in tons; null when unknown. */
  capacity: number | null;
}

export type GroupFilter = "" | OwnerGroup | "NONE";
/** "NOT_SOLD" is the default view: everything except sold vehicles. */
export type StatusFilter = "NOT_SOLD" | "ALL" | VehicleStatus;

export interface VehicleFilters {
  group: GroupFilter;
  owner: string;
  /** Selected classes; empty means every class. */
  classNames: readonly string[];
  status: StatusFilter;
  onlyAlerts: boolean;
  search: string;
  /** Only vehicles whose capacity is still unknown. */
  onlyNoCapacity: boolean;
  /** "Editar capacidades" mode of the table. Not a row filter: `filterVehicleRows` ignores it. */
  editCapacity: boolean;
}

export const DEFAULT_FILTERS: VehicleFilters = {
  group: "",
  owner: "",
  classNames: [],
  status: "NOT_SOLD",
  onlyAlerts: false,
  search: "",
  onlyNoCapacity: false,
  editCapacity: false,
};

export interface FilterOptions {
  /** Plates that stay visible under `onlyNoCapacity` even though they now have a capacity. */
  keepPlates?: ReadonlySet<string>;
}

const fold = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const plateKey = (s: string) => fold(s).replace(/[\s-]/g, "");

export function filterVehicleRows<T extends FilterableRow>(
  rows: readonly T[],
  f: VehicleFilters,
  options: FilterOptions = {},
): T[] {
  const search = fold(f.search).trim();
  const searchPlate = plateKey(f.search);

  return rows.filter((row) => {
    if (f.status === "NOT_SOLD" && row.vehicleStatus === "SOLD") return false;
    if (f.status !== "NOT_SOLD" && f.status !== "ALL" && row.vehicleStatus !== f.status) {
      return false;
    }
    if (f.group === "NONE" ? row.ownerGroup !== null : f.group && row.ownerGroup !== f.group) {
      return false;
    }
    if (f.owner === THIRD_PARTY_OWNER) {
      if (row.ownerGroup !== "THIRD_PARTY") return false;
    } else if (f.owner === NO_OWNER) {
      if (row.ownerName !== null) return false;
    } else if (f.owner && row.ownerName !== f.owner) {
      return false;
    }
    if (f.classNames.length > 0 && !f.classNames.includes(row.className)) return false;
    if (f.editCapacity && !classNeedsCapacity(row.className)) return false;
    if (f.onlyNoCapacity && row.capacity !== null && !options.keepPlates?.has(row.plate)) return false;
    if (f.onlyAlerts && row.overall !== "expired" && row.overall !== "warning") {
      return false;
    }
    if (search) {
      const inPlate = searchPlate !== "" && plateKey(row.plate).includes(searchPlate);
      const inDriver = row.driverName ? fold(row.driverName).includes(search) : false;
      if (!inPlate && !inDriver) return false;
    }
    return true;
  });
}

/** Owner filter values that stand for a set of owners instead of one name. */
export const THIRD_PARTY_OWNER = "__THIRD_PARTY__";
export const NO_OWNER = "__NONE__";

/** Own owners that are not offered in the owner filter, in uppercase to match any stored case. */
const HIDDEN_OWNERS: ReadonlySet<string> = new Set(["SANDRA MARCELA PÁEZ PORRAS"]);

export interface OwnerOption {
  /** Stored owner name, used as the filter value. */
  value: string;
  label: string;
}

/** Owner filter options: the company's own owners (El Imperio and the Páez family), never third parties. */
export function ownerOptions(rows: readonly Pick<FilterableRow, "ownerName" | "ownerGroup">[]): OwnerOption[] {
  const names = rows
    .filter((r) => r.ownerGroup === "IMPERIO" || r.ownerGroup === "PAEZ")
    .map((r) => r.ownerName)
    .filter((n): n is string => !!n && !HIDDEN_OWNERS.has(n.toLocaleUpperCase("es")));
  return [...new Set(names)]
    .sort((a, b) => a.localeCompare(b, "es"))
    .map((value) => ({ value, label: titleCase(value) }));
}

const GROUPS: readonly GroupFilter[] = ["IMPERIO", "PAEZ", "THIRD_PARTY", "NONE"];
const STATUSES: readonly StatusFilter[] = ["ALL", "ACTIVE", "IDLE", "IN_WORKSHOP", "SOLD"];

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const all = (v: string | string[] | undefined): string[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

type ParamsInput = Record<string, string | string[] | undefined> | URLSearchParams;

/** Duck-typed so Next's read-only `useSearchParams()` value counts too. */
const isSearchParams = (p: ParamsInput): p is URLSearchParams =>
  typeof (p as URLSearchParams).getAll === "function";

function paramsRecord(params: ParamsInput): Record<string, string | string[] | undefined> {
  if (!isSearchParams(params)) return params;
  const out: Record<string, string[]> = {};
  for (const [key, value] of params) (out[key] ??= []).push(value);
  return out;
}

/**
 * Initial grid filters from URL search params; bad values are ignored. `grupo`, `estado`, `alertas=1`,
 * `clase` (repeatable; a lone old `?clase=X` still works), `capacidades=1` (capacity mode, with the
 * no-capacity filter on unless `sincap=0`).
 */
export function parseFilterParams(params: ParamsInput): VehicleFilters {
  const p = paramsRecord(params);
  const group = first(p.grupo);
  const status = first(p.estado);
  const editCapacity = first(p.capacidades) === "1";
  return {
    ...DEFAULT_FILTERS,
    group: GROUPS.find((g) => g === group) ?? DEFAULT_FILTERS.group,
    status: STATUSES.find((s) => s === status) ?? DEFAULT_FILTERS.status,
    onlyAlerts: first(p.alertas) === "1",
    classNames: [...new Set(all(p.clase).filter((c) => c !== ""))],
    editCapacity,
    onlyNoCapacity: editCapacity && first(p.sincap) !== "0",
  };
}

/** Changes of the URL-backed fleet state; omitted keys are left as they are. */
export interface FleetParamsPatch {
  classNames?: readonly string[];
  editCapacity?: boolean;
  onlyNoCapacity?: boolean;
}

/** Writes the patch into `params` in place, in the shape `parseFilterParams` reads. */
export function applyFleetParams(params: URLSearchParams, patch: FleetParamsPatch): void {
  if (patch.classNames) {
    params.delete("clase");
    for (const c of patch.classNames) params.append("clase", c);
  }
  if (patch.editCapacity !== undefined) {
    if (patch.editCapacity) params.set("capacidades", "1");
    else params.delete("capacidades");
    // Entering or leaving the mode resets the no-capacity filter to its default (on inside the mode).
    params.delete("sincap");
  }
  if (patch.onlyNoCapacity !== undefined) {
    if (patch.onlyNoCapacity) params.delete("sincap");
    else params.set("sincap", "0");
  }
}
