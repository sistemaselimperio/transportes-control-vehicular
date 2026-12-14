import { and, asc, count, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { CompanyDetail, SettingsPorts } from "../application/settings-commands";
import { ISLERO_LOGO_KEY, logoExtension, parseStoredLogo, type StoredLogo } from "../domain/company";

const { companies, employees, appSettings, holidays, documentTemplates } = schema;

const toDetail = (r: typeof companies.$inferSelect): CompanyDetail => ({ id: r.id, name: r.name, nit: r.nit, logoPath: r.logoPath, logoName: r.logoName });

/** A company with its headcount, for the settings screen. */
export interface CompanyOverview {
  id: string;
  name: string;
  nit: string | null;
  logoName: string | null;
  legalRepresentative: string | null;
  address: string | null;
  city: string | null;
  hasLogo: boolean;
  /** A PDF logo cannot be shown as an image: the screen draws a placeholder (the storage path never reaches the browser). */
  logoIsPdf: boolean;
  active: number;
  retired: number;
}

export async function loadCompanyOverviews(): Promise<CompanyOverview[]> {
  const [rows, counts] = await Promise.all([
    db.select().from(companies).orderBy(asc(companies.name)),
    db.select({ companyId: employees.companyId, status: employees.status, n: count() }).from(employees).groupBy(employees.companyId, employees.status),
  ]);
  return rows.map((r) => {
    const mine = counts.filter((c) => c.companyId === r.id);
    const active = mine.filter((c) => c.status === "activo").reduce((sum, c) => sum + c.n, 0);
    const retired = mine.filter((c) => c.status !== "activo").reduce((sum, c) => sum + c.n, 0);
    return { id: r.id, name: r.name, nit: r.nit, logoName: r.logoName, legalRepresentative: r.legalRepresentative, address: r.address, city: r.city, hasLogo: r.logoPath !== null, logoIsPdf: r.logoPath !== null && logoExtension(r.logoPath) === "pdf", active, retired };
  });
}

export async function loadIsleroLogo(): Promise<StoredLogo | null> {
  const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, ISLERO_LOGO_KEY)).limit(1);
  return row ? parseStoredLogo(row.value) : null;
}

export async function loadCompanyLogoPath(id: string): Promise<string | null> {
  const [row] = await db.select({ path: companies.logoPath }).from(companies).where(eq(companies.id, id)).limit(1);
  return row?.path ?? null;
}

/** The holidays of one year (any source), oldest first. */
export async function loadHolidaysOfYear(year: number) {
  return db.select({ date: holidays.date, name: holidays.name, year: holidays.year, source: holidays.source }).from(holidays).where(eq(holidays.year, year)).orderBy(asc(holidays.date));
}

/** The years that have at least one stored holiday. */
export async function loadHolidayYears(): Promise<number[]> {
  const rows = await db.select({ year: holidays.year }).from(holidays).groupBy(holidays.year).orderBy(asc(holidays.year));
  return rows.map((r) => r.year);
}

export const settingsRepository: SettingsPorts = {
  async findCompany(id) {
    const [row] = await db.select().from(companies).where(eq(companies.id, id)).limit(1);
    return row ? toDetail(row) : null;
  },
  async listCompanyNits() {
    return db.select({ id: companies.id, nit: companies.nit }).from(companies);
  },
  async insertCompany(values) {
    const [row] = await db.insert(companies).values(values).returning({ id: companies.id });
    return row;
  },
  async updateCompany(id, values) {
    return (await db.update(companies).set(values).where(eq(companies.id, id)).returning({ id: companies.id })).length > 0;
  },
  async setCompanyLogo(id, logo) {
    const rows = await db.update(companies).set({ logoPath: logo?.path ?? null, logoName: logo?.name ?? null }).where(eq(companies.id, id)).returning({ id: companies.id });
    return rows.length > 0;
  },
  async countCompanyEmployees(id) {
    const [row] = await db.select({ n: count() }).from(employees).where(eq(employees.companyId, id));
    return row.n;
  },
  async countCompanyTemplates(id) {
    const [row] = await db.select({ n: count() }).from(documentTemplates).where(eq(documentTemplates.companyId, id));
    return row.n;
  },
  async deleteCompany(id) {
    return (await db.delete(companies).where(eq(companies.id, id)).returning({ id: companies.id })).length > 0;
  },
  getIsleroLogo: loadIsleroLogo,
  async setIsleroLogo(logo) {
    // A removed logo is stored as `{}`, as the legacy app did, so the row (and its history) stays.
    const value: Record<string, unknown> = logo ? { path: logo.path, name: logo.name } : {};
    await db
      .insert(appSettings)
      .values({ key: ISLERO_LOGO_KEY, value })
      .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
  },
  async findHoliday(date) {
    const [row] = await db.select({ date: holidays.date, name: holidays.name, year: holidays.year, source: holidays.source }).from(holidays).where(eq(holidays.date, date)).limit(1);
    return row ?? null;
  },
  async upsertLocalHoliday({ date, name }) {
    await db
      .insert(holidays)
      .values({ date, name, year: Number(date.slice(0, 4)), source: "local" })
      .onConflictDoUpdate({ target: holidays.date, set: { name }, setWhere: eq(holidays.source, "local") });
  },
  async deleteHoliday(date) {
    return (await db.delete(holidays).where(and(eq(holidays.date, date), eq(holidays.source, "local"))).returning({ date: holidays.date })).length > 0;
  },
};

