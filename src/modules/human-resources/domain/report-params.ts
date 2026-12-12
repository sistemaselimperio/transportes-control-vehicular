/** The filters of the payroll report, read from the query string (so the screen and the Excel route agree). */
import { isPeriodKey, periodBounds, periodKeyOf, periodKeysOfYear } from "./payroll";

type RawParams = Record<string, string | string[] | undefined>;

export type ReportStatus = "activo" | "retirado" | "todos";

export interface ReportParams {
  periodKey: string;
  /** Empty = every company. */
  companyId: string;
  status: ReportStatus;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

/** The quincenas the report offers: last year's and this year's that have started, newest first. */
export function reportPeriodOptions(today: string): string[] {
  const year = Number(today.slice(0, 4));
  return [...periodKeysOfYear(year - 1), ...periodKeysOfYear(year)].filter((key) => periodBounds(key).start <= today).reverse();
}

/** `periodo`, `empresa` and `estado`; anything unknown falls back to the current quincena / no filter. */
export function parseReportParams(params: RawParams, today: string): ReportParams {
  const period = first(params.periodo);
  const company = first(params.empresa);
  const status = first(params.estado);
  return {
    periodKey: isPeriodKey(period) && reportPeriodOptions(today).includes(period) ? period : periodKeyOf(today),
    companyId: UUID.test(company) ? company : "",
    status: status === "activo" || status === "retirado" ? status : "todos",
  };
}
