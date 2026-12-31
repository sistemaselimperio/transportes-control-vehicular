/** The daily allotment of tractor units ("mulas") to the three groups ("Mulas" tab). */
import { daysBetween, type IsoDate } from "@/modules/shared/domain/dates";
import { STATUS_LABELS } from "@/modules/vehicles/domain/vehicle-row";

export const MULE_GROUPS = ["esperanza", "maria", "yohana"] as const;
export type MuleGroup = (typeof MULE_GROUPS)[number];

export const MULE_GROUP_LABELS: Record<MuleGroup, string> = { esperanza: "Esperanza", maria: "María", yohana: "Yohana" };
/** The small label under a group's name. */
export const MULE_GROUP_HINTS: Partial<Record<MuleGroup, string>> = { yohana: "Costa" };

/** The group as written in running text: "Yohana (Costa)". */
export function groupName(group: MuleGroup): string {
  const hint = MULE_GROUP_HINTS[group];
  return hint ? `${MULE_GROUP_LABELS[group]} (${hint})` : MULE_GROUP_LABELS[group];
}

export const MULE_STATUSES = ["pendiente", "confirmada"] as const;
export type MuleStatus = (typeof MULE_STATUSES)[number];

export const MULE_CLASS_NAME = "Tractocamión";
export const isMuleClass = (className: string): boolean => className === MULE_CLASS_NAME;

/** Search param with any day of the week on screen. */
export const WEEK_PARAM = "semana";

export const MAX_ASSIGN_DAYS = 31;
export const DAY_NOTE_MAX = 120;
export const MULE_COMMENT_MAX = 120;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar day: "2026-02-31" is not one. */
export function isCalendarDay(value: unknown): value is IsoDate {
  if (typeof value !== "string" || !ISO_DAY.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export const addDays = (date: IsoDate, days: number): IsoDate => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** 0 is Sunday. */
const weekday = (date: IsoDate): number => new Date(`${date}T00:00:00Z`).getUTCDay();

/** Every day from `from` to `to`, both included. */
export const datesBetween = (from: IsoDate, to: IsoDate): IsoDate[] => Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => addDays(from, i));

/** Sundays and holidays are shown but locked: nothing is allotted, moved, confirmed or noted on them. */
export const isRestDay = (date: IsoDate, holidays: ReadonlySet<IsoDate>): boolean => weekday(date) === 0 || holidays.has(date);

/** The Monday of the week of `?semana=`; anything invalid is the current week. */
export function resolveWeek(value: unknown, today: IsoDate): IsoDate {
  const date = isCalendarDay(value) ? value : today;
  return addDays(date, -((weekday(date) + 6) % 7));
}

export const shiftWeek = (monday: IsoDate, weeks: number): IsoDate => addDays(monday, weeks * 7);

/** Assigning, moving and confirming a day from today on needs an active vehicle; history can be corrected freely. */
export const needsActiveVehicle = (dates: readonly IsoDate[], today: IsoDate): boolean => dates.some((date) => date >= today);

/** Why an allotted mula cannot be counted on for this day, from its current status. */
export function muleAlert(status: string | null, date: IsoDate, today: IsoDate): string | null {
  if (status === null || status === "ACTIVE" || date < today) return null;
  return STATUS_LABELS[status as keyof typeof STATUS_LABELS] ?? "No activa";
}

export interface MuleClash {
  date: IsoDate;
  group: MuleGroup;
}

/** What the user chose for a clashing day, naming the group they saw there. */
export interface ClashDecision {
  date: IsoDate;
  from: MuleGroup;
  action: "move" | "keep";
}

export type AssignmentPlan = { ok: true; inserts: IsoDate[]; moves: IsoDate[] } | { ok: false; clashes: MuleClash[] };

/**
 * What assigning these days to `group` writes. A day in another group is only moved or left when the decision
 * names that same group; otherwise every clash is returned and nothing is planned.
 */
export function planAssignment(
  dates: readonly IsoDate[],
  group: MuleGroup,
  existing: ReadonlyArray<{ date: IsoDate; group: MuleGroup }>,
  decisions: readonly ClashDecision[],
): AssignmentPlan {
  const current = new Map(existing.map((row) => [row.date, row.group]));
  const decided = new Map(decisions.map((d) => [d.date, d]));
  const inserts: IsoDate[] = [];
  const moves: IsoDate[] = [];
  const clashes: MuleClash[] = [];
  let undecided = false;
  for (const date of dates) {
    const there = current.get(date);
    const decision = decided.get(date);
    if (there === undefined) {
      if (decision?.action !== "keep") inserts.push(date);
    } else if (there !== group) {
      clashes.push({ date, group: there });
      if (decision?.from !== there) undecided = true;
      else if (decision.action === "move") moves.push(date);
    }
  }
  return undecided ? { ok: false, clashes } : { ok: true, inserts, moves };
}

export const clashLabel = (group: MuleGroup): string => `Dejar con ${groupName(group)}`;

export const muleKey = (date: IsoDate, vehicleId: number): string => `${date}|${vehicleId}`;

/** The loading schedule's warning: Esperanza's own mulas are the expected ones. */
export const muleScheduleWarning = (group: MuleGroup | undefined): string | null =>
  group === undefined || group === "esperanza" ? null : `Esta mula es de ${groupName(group)} ese día.`;

/** The assign panel's notice of the requests. */
export const muleAssignNotice = (group: MuleGroup | undefined): string | null => (group === undefined ? null : `Mula de ${groupName(group)} ese día.`);

export interface Mule {
  id: number;
  plate: string;
  status: string;
}

export interface MuleEntry {
  id: number;
  date: IsoDate;
  /** Null when the vehicle was deleted; `plate` stays. */
  vehicleId: number | null;
  plate: string;
  group: MuleGroup;
  status: MuleStatus;
  comment: string;
  version: number;
  vehicleStatus: string | null;
}

export interface MuleChange {
  date: IsoDate;
  vehicleId: number | null;
  plate: string;
  by: string | null;
  at: Date;
}

export type MuleCellEntry = MuleEntry & { alert: string | null; lastChange: { by: string | null; at: Date } | null };

export interface MuleDay {
  date: IsoDate;
  isToday: boolean;
  marker: "FESTIVO" | "DOMINGO" | null;
  holidayName: string | null;
  note: string;
  groups: Record<MuleGroup, MuleCellEntry[]>;
  /** Active mulas not allotted this day. */
  free: Mule[];
  pending: number;
}

/** The log keeps the id of a deleted vehicle but its allotment does not: that one is found by plate. */
const changeKey = (row: { date: IsoDate; vehicleId: number | null; plate: string }): string => `${row.date}|${row.vehicleId ?? row.plate}`;

/** The week from `monday`, one day per column. */
export function buildMuleWeek({
  monday,
  today,
  mules,
  entries,
  holidays,
  notes,
  changes,
}: {
  monday: IsoDate;
  today: IsoDate;
  mules: readonly Mule[];
  entries: readonly MuleEntry[];
  holidays: ReadonlyArray<{ date: IsoDate; name: string }>;
  notes: ReadonlyArray<{ date: IsoDate; note: string }>;
  changes: readonly MuleChange[];
}): MuleDay[] {
  const holidayNames = new Map(holidays.map((h) => [h.date, h.name]));
  const noteTexts = new Map(notes.map((n) => [n.date, n.note]));
  const last = new Map<string, MuleChange>();
  for (const change of changes) {
    for (const key of new Set([changeKey(change), changeKey({ ...change, vehicleId: null })])) {
      const seen = last.get(key);
      if (!seen || seen.at <= change.at) last.set(key, change);
    }
  }

  return datesBetween(monday, addDays(monday, 6)).map((date) => {
    const ofDay = entries
      .filter((e) => e.date === date)
      .sort((a, b) => a.plate.localeCompare(b.plate))
      .map((e) => {
        const change = last.get(changeKey(e));
        return { ...e, alert: muleAlert(e.vehicleStatus, date, today), lastChange: change ? { by: change.by, at: change.at } : null };
      });
    const taken = new Set(ofDay.map((e) => e.vehicleId));
    const holidayName = holidayNames.get(date) ?? null;
    return {
      date,
      isToday: date === today,
      marker: holidayName !== null ? "FESTIVO" : weekday(date) === 0 ? "DOMINGO" : null,
      holidayName,
      note: noteTexts.get(date) ?? "",
      groups: Object.fromEntries(MULE_GROUPS.map((group) => [group, ofDay.filter((e) => e.group === group)])) as Record<MuleGroup, MuleCellEntry[]>,
      free: mules.filter((m) => m.status === "ACTIVE" && !taken.has(m.id)),
      pending: ofDay.filter((e) => e.status === "pendiente").length,
    };
  });
}

export interface FreeMule {
  mule: Mule;
  dates: IsoDate[];
  /** Free on all the days looked at. */
  everyDay: boolean;
}

/** The days the free mulas are counted on: working days, from today on in the current week. */
export function freeDays<T extends Pick<MuleDay, "date" | "marker">>(days: readonly T[], today: IsoDate): readonly T[] {
  const ahead = days.filter((d) => d.date >= today);
  const shown = ahead.length > 0 ? ahead : days;
  return shown.filter((d) => d.marker === null);
}

const DAY_NAMES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"] as const;

/** Names the stretch of `freeDays`, never empty, for the mulas free on all of it. */
export function freeDaysTitle(shown: ReadonlyArray<Pick<MuleDay, "date">>, today: IsoDate): string {
  const first = shown[0].date;
  const last = shown[shown.length - 1].date;
  const monday = resolveWeek(first, today);
  if (today <= monday || today > addDays(monday, 6)) return "Libres toda la semana";
  const lastName = DAY_NAMES[weekday(last)];
  if (first === last) return first === today ? "Libres hoy" : `Libres el ${lastName}`;
  return `Libres ${first === today ? "de hoy" : `del ${DAY_NAMES[weekday(first)]}`} al ${lastName}`;
}

/** Each free mula once, with its free days among `shown`. */
export function freeMules(shown: ReadonlyArray<Pick<MuleDay, "date" | "free">>): FreeMule[] {
  const found = new Map<number, { mule: Mule; dates: IsoDate[] }>();
  for (const { date, free } of shown) {
    for (const mule of free) {
      const seen = found.get(mule.id);
      if (seen) seen.dates.push(date);
      else found.set(mule.id, { mule, dates: [date] });
    }
  }
  return [...found.values()].map((f) => ({ ...f, everyDay: f.dates.length === shown.length })).sort((a, b) => Number(b.everyDay) - Number(a.everyDay));
}

/** What is being dragged: a free plate of a day, or an allotted one. */
export type DropSource =
  | { kind: "free"; date: IsoDate; vehicleId: number; plate: string }
  | { kind: "chip"; id: number; version: number; date: IsoDate; group: MuleGroup; vehicleId: number | null; plate: string };

export type DropTarget = { kind: "cell"; date: IsoDate; group: MuleGroup } | /** `date` null: the free row of the whole week. */ { kind: "libres"; date: IsoDate | null };

type DropSeen = { id: number; version: number };

export type DropIntent =
  | { kind: "assign" | "copy"; vehicleId: number; plate: string; date: IsoDate; group: MuleGroup }
  | { kind: "clash"; vehicleId: number; plate: string; date: IsoDate; group: MuleGroup; current: MuleGroup }
  | { kind: "move"; seen: DropSeen; plate: string; date: IsoDate; group: MuleGroup }
  | { kind: "remove"; seen: DropSeen; plate: string; date: IsoDate };

/** What dropping `source` on `target` means, given the week's allotments; null when it means nothing. */
export function planDrop(source: DropSource, target: DropTarget, entries: ReadonlyArray<{ date: IsoDate; vehicleId: number | null; group: MuleGroup }>): DropIntent | null {
  const { plate } = source;
  if (target.kind === "libres") {
    if (source.kind !== "chip" || (target.date !== null && target.date !== source.date)) return null;
    return { kind: "remove", seen: { id: source.id, version: source.version }, plate, date: source.date };
  }
  const { date } = target;
  if (source.kind === "chip") {
    const seen = { id: source.id, version: source.version };
    if (date === source.date) return target.group === source.group ? null : { kind: "move", seen, plate, date, group: target.group };
  }
  if (source.vehicleId === null) return null;
  const { vehicleId } = source;
  const current = entries.find((e) => e.date === date && e.vehicleId === vehicleId)?.group;
  if (current === target.group) return null;
  const drop = { vehicleId, plate, date, group: target.group };
  if (current !== undefined) return { kind: "clash", ...drop, current };
  return { kind: source.kind === "chip" ? "copy" : "assign", ...drop };
}
