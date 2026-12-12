/** Colombian public holidays as the Nager.Date API returns them, and which years still need loading. */
import { HumanResourcesError } from "./employee";
import type { HolidayRecord } from "./novelty";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The holidays of `year` in a Nager.Date response; refuses a response with none (nothing is ever made up). */
export function parseNagerHolidays(payload: unknown, year: number): HolidayRecord[] {
  if (!Array.isArray(payload)) throw new HumanResourcesError("El servicio de festivos respondió algo inesperado.");
  const rows: HolidayRecord[] = [];
  for (const item of payload as unknown[]) {
    if (typeof item !== "object" || item === null) continue;
    const { date, localName, name } = item as { date?: unknown; localName?: unknown; name?: unknown };
    if (typeof date !== "string" || !ISO_DATE.test(date) || !date.startsWith(`${year}-`)) continue;
    const label = typeof localName === "string" && localName ? localName : typeof name === "string" && name ? name : "Festivo";
    rows.push({ date, name: label, year, source: "api" });
  }
  if (rows.length === 0) throw new HumanResourcesError(`El servicio de festivos no devolvió festivos de ${year}.`);
  return rows;
}

/** The current and the next year, when the database has no holiday of them: the calculations would count them as working days. */
export function holidayYearsMissing(holidays: ReadonlyArray<{ year: number }>, today: string): number[] {
  const current = Number(today.slice(0, 4));
  return [current, current + 1].filter((y) => !holidays.some((h) => h.year === y));
}
