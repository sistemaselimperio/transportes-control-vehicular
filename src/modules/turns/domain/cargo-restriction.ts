/** The cargo traffic restrictions the Ministry of Transport publishes in its bulletins: how a row is read and shown. */
import { daysBetween, formatShortDate, type IsoDate } from "@/modules/shared/domain/dates";
import { isCalendarDay } from "./mule-allotment";

/** A row of a bulletin's schedule table as plain text, one paragraph per line. */
export interface RawScheduleRow {
  day: string;
  date: string;
  schedule: string;
}

export interface RawBulletin {
  rows: RawScheduleRow[];
  roads: string[];
  exemptRoads: string[];
}

export interface RestrictionDay {
  date: IsoDate;
  /** False for a day the bulletin lists only to say it has no restriction. */
  applies: boolean;
  /** "HH:MM"; both null when the row has no main schedule: its text says it. */
  starts: string | null;
  ends: string | null;
  /** Where it applies, in the Ministry's own words. */
  text: string;
}

/** Something a person has to check in the bulletin itself; `date` is null when it is not about one day. */
export interface BulletinProblem {
  date: IsoDate | null;
  text: string;
}

export interface Bulletin {
  days: RestrictionDay[];
  roads: string[];
  exemptRoads: string[];
  problems: BulletinProblem[];
}

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const WEEKDAYS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];

/** Lower case, without accents. */
const plain = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

/** "02 de enero de 2027", with either "de" missing. */
function readDate(text: string): IsoDate | null {
  const match = /(\d{1,2})\s+(?:de\s+)?([a-z]+)\s+(?:del?\s+)?(\d{4})/.exec(plain(text));
  if (!match) return null;
  const month = MONTHS.indexOf(match[2] === "setiembre" ? "septiembre" : match[2]) + 1;
  const date = `${match[3]}-${String(month).padStart(2, "0")}-${match[1].padStart(2, "0")}`;
  return isCalendarDay(date) ? date : null;
}

const HOURS = /^(\d{1,2}):(\d{2})\s*(?:horas\s*)?(?:a|hasta las?)\s*(\d{1,2}):(\d{2})\s*(?:horas)?[\s.:]*/i;

function readTime(hour: string, minute: string): string | null {
  const minutes = Number(hour) * 60 + Number(minute);
  return Number(minute) < 60 && minutes <= 24 * 60 ? `${hour.padStart(2, "0")}:${minute}` : null;
}

/** Reads one row. Nothing is guessed: what is not understood comes back as a problem. */
export function readScheduleRow(row: RawScheduleRow): { day: RestrictionDay | null; problem: BulletinProblem | null } {
  const date = readDate(row.date);
  if (!date) return { day: null, problem: { date: null, text: `no se entendió la fecha «${row.date.trim()}»` } };
  // The weekday is written apart from the date: when they disagree one of the two is wrong, so the day is not shown.
  const weekday = WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
  if (!plain(row.day).includes(weekday)) {
    return { day: null, problem: { date, text: `el ${formatShortDate(date)} no coincide con el día escrito («${row.day.trim()}»)` } };
  }

  const schedule = row.schedule.trim();
  if (/^no aplica\b/.test(plain(schedule))) return { day: { date, applies: false, starts: null, ends: null, text: "" }, problem: null };
  const hours = HOURS.exec(schedule);
  const starts = hours && readTime(hours[1], hours[2]);
  const ends = hours && readTime(hours[3], hours[4]);
  if (!hours || !starts || !ends) {
    // There is a restriction, only its hours are unclear: it is shown without them.
    return { day: { date, applies: true, starts: null, ends: null, text: schedule }, problem: { date, text: `el ${formatShortDate(date)} no tiene un horario claro` } };
  }
  return { day: { date, applies: true, starts, ends, text: schedule.slice(hours[0].length).trim() }, problem: null };
}

export function readBulletin(raw: RawBulletin): Bulletin {
  const read = raw.rows.map(readScheduleRow);
  const days = read.flatMap((r) => r.day ?? []);
  const problems = read.flatMap((r) => r.problem ?? []);
  const seen = new Set<IsoDate>();
  for (const { date } of days) {
    if (seen.has(date)) problems.push({ date, text: `el ${formatShortDate(date)} aparece más de una vez` });
    seen.add(date);
  }
  if (days.length === 0) problems.push({ date: null, text: "no se encontró la tabla de horarios" });
  else if (raw.roads.length === 0) problems.push({ date: null, text: "no se encontró la lista de vías" });
  return { days, roads: raw.roads, exemptRoads: raw.exemptRoads, problems };
}

/** Whether a publication, by the words of its address, may carry a restriction schedule. */
export const mayBeBulletin = (slug: string): boolean => /boletin-estrategico|restricci/.test(slug);

/** A bulletin by its address: one without a schedule has to be checked; a news item without it is just news. */
export const isBulletin = (slug: string): boolean => slug.startsWith("boletin");

/** A bulletin as it was stored. */
export interface StoredBulletin extends Bulletin {
  id: number;
  url: string;
  /** The Bogotá day it was first read. */
  foundOn: IsoDate;
}

export interface RestrictionData {
  /** The days with a restriction. A day the bulletin repeats has more than one: all are shown. */
  byDate: Record<IsoDate, (RestrictionDay & { bulletinId: number })[]>;
  bulletins: Record<number, { url: string; roads: string[]; exemptRoads: string[] }>;
  /** What the admin has to check by hand; empty for everyone else. */
  review: { url: string | null; text: string }[];
}

export const NO_RESTRICTIONS: RestrictionData = { byDate: {}, bulletins: {}, review: [] };

/** The restrictions of each day; the newest bulletin that talks about a day replaces the earlier ones. */
export function restrictionsByDate(bulletins: readonly StoredBulletin[], from: IsoDate): Pick<RestrictionData, "byDate" | "bulletins"> {
  const byDate: RestrictionData["byDate"] = {};
  const used: RestrictionData["bulletins"] = {};
  const settled = new Set<IsoDate>();
  for (const { id, url, roads, exemptRoads, days } of [...bulletins].sort((a, b) => b.id - a.id)) {
    const open = days.filter((d) => d.date >= from && !settled.has(d.date));
    for (const day of open) {
      settled.add(day.date);
      if (!day.applies) continue;
      (byDate[day.date] ??= []).push({ ...day, bulletinId: id });
      used[id] = { url, roads, exemptRoads };
    }
  }
  return { byDate, bulletins: used };
}

const DAYS_AHEAD = 5;

/** The restricted days a tab warns about: all those of its range, and the next ones until there are five. */
export function restrictedDates(byDate: RestrictionData["byDate"], range: { from: IsoDate; to: IsoDate }): IsoDate[] {
  return Object.keys(byDate)
    .filter((date) => date >= range.from)
    .sort()
    .filter((date, i) => date <= range.to || i < DAYS_AHEAD);
}

const UNREADABLE_NOTICE_DAYS = 30;
const STALE_AFTER_DAYS = 3;

/** What to check by hand: the problems still ahead, and the readings that stopped working. */
export function restrictionReview({ bulletins, lastReadOn, today }: { bulletins: readonly StoredBulletin[]; lastReadOn: IsoDate | null; today: IsoDate }): RestrictionData["review"] {
  const review: RestrictionData["review"] = [];
  for (const bulletin of bulletins) {
    const last = bulletin.days.reduce((max, d) => (d.date > max ? d.date : max), "");
    const recent = last >= today || daysBetween(bulletin.foundOn, today) <= UNREADABLE_NOTICE_DAYS;
    const open = bulletin.problems.filter((p) => (p.date ? p.date >= today : recent));
    if (open.length > 0) review.push({ url: bulletin.url, text: `Revisa el boletín de restricciones: ${open.map((p) => p.text).join("; ")}.` });
  }
  if (!lastReadOn) review.push({ url: null, text: "Aún no se han leído los boletines de restricciones de carga. Recarga la página en un minuto." });
  else if (daysBetween(lastReadOn, today) >= STALE_AFTER_DAYS) {
    review.push({ url: null, text: `No se han podido consultar los boletines de restricciones desde el ${formatShortDate(lastReadOn)}.` });
  }
  return review;
}

/** "9:30 a. m.", "3 p. m.", with spaces that never break. */
function clock(time: string): string {
  const [hour, minute] = time.split(":").map(Number);
  const half = hour % 24 < 12 ? "a.\u00a0m." : "p.\u00a0m.";
  return `${hour % 12 || 12}${minute ? `:${String(minute).padStart(2, "0")}` : ""}\u00a0${half}`;
}

export const restrictionHours = ({ starts, ends }: Pick<RestrictionDay, "starts" | "ends">): string => (starts && ends ? `${clock(starts)} a ${clock(ends)}` : "Horario en el boletín");

/** Whether it covers every road of the bulletin's list, not only some of them. */
export const coversAllRoads = (text: string): boolean => /(todas las|\d+) vias a restringir/.test(plain(text));

/** Whether the text gives some roads hours of their own, apart from the main ones. */
export const hasOtherHours = (text: string): boolean => /\d{1,2}:\d{2}/.test(text);

export const restrictionScope = (text: string): string =>
  `${coversAllRoads(text) ? "Todas las vías de la lista" : "Solo algunas vías"}${hasOtherHours(text) ? ", con otro horario en algunas" : ""}`;

const LOWER_WORDS = new Set("a al aplica calle con de del desde e el en hasta incluye km la las limite límite los municipal o peaje por puente sector variante vía y".split(" "));

/** A road as it is shown: the bulletin writes them in capitals, with any kind of dash. */
export function roadLabel(road: string): string {
  return road
    .replace(/\s*[-–—]\s*/g, " – ")
    .replace(/\p{L}+/gu, (word, at: number, whole: string) => {
      const lower = word.toLowerCase();
      const opens = at === 0 || whole.slice(0, at).endsWith("– ");
      return !opens && LOWER_WORDS.has(lower) ? lower : lower.charAt(0).toUpperCase() + lower.slice(1);
    });
}

/** The roads that contain every word of the query, whatever its accents and capitals, in alphabetical order. */
export function findRoads(roads: readonly string[], query: string): string[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return roads
    .map(roadLabel)
    .filter((road) => words.every((word) => plain(road).includes(word)))
    .sort((a, b) => a.localeCompare(b, "es"));
}
