/** The from–to days the enturnamientos table shows, read from the URL. */
import { daysBetween, type IsoDate } from "@/modules/shared/domain/dates";
import { TURNS_VIEW_PARAM, type TurnsViewKey } from "./turns-view";

export interface TurnRange {
  from: IsoDate;
  to: IsoDate;
}

/** The longest range, in days counting both ends: keeps the query bounded. */
export const MAX_RANGE_DAYS = 90;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function isoDay(value: unknown): IsoDate | null {
  if (typeof value !== "string" || !ISO_DAY.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00Z`);
  // Round-trip so "2026-02-31" is not silently read as March.
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value ? value : null;
}

function shiftDays(iso: IsoDate, days: number): IsoDate {
  const time = Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000;
  return new Date(time).toISOString().slice(0, 10);
}

/**
 * The range of `desde`/`hasta` (or the old single-day `fecha`); today when nothing valid is given. A
 * reversed range is swapped and one longer than {@link MAX_RANGE_DAYS} keeps its end.
 */
export function resolveTurnRange(params: { desde?: unknown; hasta?: unknown; fecha?: unknown }, today: IsoDate): TurnRange {
  const single = isoDay(params.fecha);
  const desde = isoDay(params.desde) ?? single;
  const hasta = isoDay(params.hasta) ?? single;
  let from = desde ?? hasta ?? today;
  let to = hasta ?? desde ?? today;
  if (from > to) [from, to] = [to, from];
  if (daysBetween(from, to) >= MAX_RANGE_DAYS) from = shiftDays(to, -(MAX_RANGE_DAYS - 1));
  return { from, to };
}

export function isMultiDay(range: TurnRange): boolean {
  return range.from !== range.to;
}

/** The page URL of a range: the bare page for today. `view` is kept in it unless it is the default one. */
export function rangeHref(range: TurnRange, today: IsoDate, view: TurnsViewKey = "solicitudes"): string {
  const params = new URLSearchParams();
  if (range.from !== today || range.to !== today) {
    params.set("desde", range.from);
    params.set("hasta", range.to);
  }
  if (view !== "solicitudes") params.set(TURNS_VIEW_PARAM, view);
  const query = params.toString();
  return query === "" ? "/enturnamientos" : `/enturnamientos?${query}`;
}
