/**
 * Working days as the legacy HR app counted them: Monday to Saturday, excluding Colombian public
 * holidays. The holidays are always an argument (read from the database per request); nothing here
 * holds state. Dates are ISO calendar days ("YYYY-MM-DD") walked in UTC, so no timezone can shift them.
 */
export type HolidaySet = ReadonlySet<string>;

function toUtc(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** Sunday: never a working day in Colombia. */
export function isSunday(day: string): boolean {
  return toUtc(day).getUTCDay() === 0;
}

/** Monday to Saturday that is not a holiday. */
export function isWorkingDay(day: string, holidays: HolidaySet): boolean {
  return !isSunday(day) && !holidays.has(day);
}

/** Working days between two dates, both included. */
export function workingDaysInclusive(startISO: string, endISO: string, holidays: HolidaySet): number {
  if (!startISO || !endISO || startISO > endISO) return 0;
  let count = 0;
  const end = toUtc(endISO).getTime();
  for (const d = toUtc(startISO); d.getTime() <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    if (!isSunday(d.toISOString().slice(0, 10)) && !holidays.has(d.toISOString().slice(0, 10))) count++;
  }
  return count;
}

/** Working days shared by two ranges, both ends included. */
export function workingOverlapDays(aStart: string, aEnd: string, bStart: string, bEnd: string, holidays: HolidaySet): number {
  const start = aStart > bStart ? aStart : bStart;
  const end = aEnd < bEnd ? aEnd : bEnd;
  if (start > end) return 0;
  return workingDaysInclusive(start, end, holidays);
}
