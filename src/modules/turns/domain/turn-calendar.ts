/** Calendar of the jornadas: they exist Monday to Saturday, never on Sunday. Pure ISO-day arithmetic. */
import type { IsoDate } from "@/modules/shared/domain/dates";

const MS_PER_DAY = 86_400_000;

function toUtc(iso: IsoDate): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/** The ISO day `days` calendar days after (or before, when negative) `iso`. */
export function addDays(iso: IsoDate, days: number): IsoDate {
  return new Date(toUtc(iso) + days * MS_PER_DAY).toISOString().slice(0, 10);
}

export function isSunday(iso: IsoDate): boolean {
  return new Date(toUtc(iso)).getUTCDay() === 0;
}

/** The first working day (Monday to Saturday) after `iso`. */
export function nextWorkingDay(iso: IsoDate): IsoDate {
  const next = addDays(iso, 1);
  return isSunday(next) ? addDays(next, 1) : next;
}

/** Whether the early window of the next working day's jornada falls on `today` (false on a Sunday: Monday's is Saturday's). */
export function earlyWindowRunsToday(today: IsoDate): boolean {
  return previousWorkingDay(nextWorkingDay(today)) === today;
}

/** The last working day (Monday to Saturday) before `iso`: the day an "anticipada" window of that jornada falls on. */
export function previousWorkingDay(iso: IsoDate): IsoDate {
  const previous = addDays(iso, -1);
  return isSunday(previous) ? addDays(previous, -1) : previous;
}

/** How many days ahead of today a request can be made. */
export const MAX_ADVANCE_DAYS = 30;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The message of a date nobody may enturn on (invalid, past, a Sunday or too far ahead), or null when it is fine. */
export function bookingDateProblem(date: IsoDate, today: IsoDate): string | null {
  if (!ISO_DAY.test(date) || addDays(date, 0) !== date) return "La fecha no es válida.";
  if (date < today) return "Esa fecha ya pasó.";
  if (isSunday(date)) return "No hay pedidos los domingos.";
  if (date > addDays(today, MAX_ADVANCE_DAYS)) return `Solo se puede pedir hasta con ${MAX_ADVANCE_DAYS} días de anticipación.`;
  return null;
}

/** Whether a request may be made for `date`: today up to today + 30 days, never on a Sunday. */
export function isBookableDate(date: IsoDate, today: IsoDate): boolean {
  return bookingDateProblem(date, today) === null;
}

/**
 * Whether `date` is booked freely, at any hour and by anyone who may enturn: bookable and after the next working
 * day. Today and the next working day keep the reception windows.
 */
export function isFreeBookingDate(date: IsoDate, today: IsoDate): boolean {
  return isBookableDate(date, today) && date > nextWorkingDay(today);
}
