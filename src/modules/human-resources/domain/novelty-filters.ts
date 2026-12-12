/** The filters of the novelties screens, read from the query string (so a view can be shared and reloaded). */

type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

/** The year of the quincena table: `anio`, or the current year when absent or implausible. */
export function parseNoveltyYear(raw: string | string[] | undefined, today: string): number {
  const value = first(raw).trim();
  if (/^\d{4}$/.test(value) && Number(value) >= 2000 && Number(value) < 2100) return Number(value);
  return Number(today.slice(0, 4));
}

export interface NoveltyFilters {
  /** "YYYY-MM", or null for every month. */
  month: string | null;
  search: string;
  /** Empty = every company. */
  companyId: string;
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * `mes` ("YYYY-MM", "todos" or blank for every month), `q` and `empresa`. A missing or invalid month
 * is the current one.
 */
export function parseNoveltyFilters(params: RawParams, today: string): NoveltyFilters {
  const month = first(params.mes);
  const every = params.mes !== undefined && (month === "" || month === "todos");
  return {
    month: every ? null : MONTH.test(month) ? month : today.slice(0, 7),
    search: first(params.q).trim(),
    companyId: first(params.empresa),
  };
}

/** First and last day of a "YYYY-MM" month. */
export function monthBounds(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
