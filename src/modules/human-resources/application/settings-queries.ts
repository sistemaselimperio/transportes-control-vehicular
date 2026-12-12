/**
 * Reads of the settings screen. Never cached: every read re-checks the `hasHumanResources` flag of the
 * session user.
 */
import { requireHumanResources } from "@/lib/session";
import { todayInBogota } from "@/modules/shared/domain/dates";
import { logoExtension } from "../domain/company";
import type { HolidayRecord } from "../domain/novelty";
import { loadCompanyOverviews, loadHolidaysOfYear, loadHolidayYears, loadIsleroLogo, type CompanyOverview } from "../infrastructure/settings-repository";

export interface SettingsView {
  companies: CompanyOverview[];
  isleroLogo: { name: string; isPdf: boolean } | null;
  /** The holidays of `year`. */
  holidays: HolidayRecord[];
  year: number;
  /** The years offered in the selector: the stored ones plus the current and the next. */
  years: number[];
  today: string;
}

/** The year of the `?anio=` parameter when it is a plausible one, else the current year. */
export function parseHolidayYear(raw: string | string[] | undefined, today: string): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const year = Number(value);
  return value !== undefined && Number.isInteger(year) && year > 2000 && year < 2100 ? year : Number(today.slice(0, 4));
}

export async function getSettingsView(requestedYear: string | string[] | undefined): Promise<SettingsView> {
  await requireHumanResources();
  const today = todayInBogota();
  const year = parseHolidayYear(requestedYear, today);
  const current = Number(today.slice(0, 4));
  const [companies, isleroLogo, holidays, stored] = await Promise.all([loadCompanyOverviews(), loadIsleroLogo(), loadHolidaysOfYear(year), loadHolidayYears()]);
  const years = [...new Set([...stored, current, current + 1, year])].sort((a, b) => a - b);
  return { companies, isleroLogo: isleroLogo && { name: isleroLogo.name, isPdf: logoExtension(isleroLogo.path) === "pdf" }, holidays, year, years, today };
}
