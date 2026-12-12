import { and, asc, desc, eq, gte, lte, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { db, schema } from "@/db";
import type { NoveltyPorts } from "../application/novelty-commands";
import type { EmploymentSpan, EntitlementRecord, HolidayRecord, IncapacityRecord, LeaveRecord, LicenseRecord, PayrollOverrideRecord, VacationRecord } from "../domain/novelty";

const { employees, incapacities, leaves, licenses, vacations, vacationEntitlements, payrollPeriods, holidays } = schema;

/* The numeric columns come back from node-postgres as text: the domain works with numbers. */
const toIncapacity = (r: typeof incapacities.$inferSelect): IncapacityRecord => ({
  id: r.id,
  employeeId: r.employeeId,
  type: r.type,
  startDate: r.startDate,
  endDate: r.endDate,
  certificatePath: r.certificatePath,
  notes: r.notes,
});

const toLeave = (r: typeof leaves.$inferSelect): LeaveRecord => ({
  id: r.id,
  employeeId: r.employeeId,
  type: r.type,
  startDate: r.startDate,
  endDate: r.endDate,
  days: Number(r.days),
  reason: r.reason,
  notes: r.notes,
});

const toLicense = (r: typeof licenses.$inferSelect): LicenseRecord => ({
  id: r.id,
  employeeId: r.employeeId,
  type: r.type,
  startDate: r.startDate,
  endDate: r.endDate,
  days: Number(r.days),
  reason: r.reason,
  notes: r.notes,
});

const toVacation = (r: typeof vacations.$inferSelect): VacationRecord => ({
  id: r.id,
  employeeId: r.employeeId,
  year: r.year,
  startDate: r.startDate,
  endDate: r.endDate,
  days: Number(r.days),
  destination: r.destination,
  notes: r.notes,
});

const toEntitlement = (r: typeof vacationEntitlements.$inferSelect): EntitlementRecord => ({ id: r.id, employeeId: r.employeeId, year: r.year, entitledDays: Number(r.entitledDays) });

const toOverride = (r: typeof payrollPeriods.$inferSelect): PayrollOverrideRecord => ({ id: r.id, employeeId: r.employeeId, periodKey: r.periodKey, baseDays: Number(r.baseDays), notes: r.notes });

/** Newest first, like the legacy lists. */
const NEWEST = (startDate: AnyPgColumn) => desc(startDate);

/** Optional filter on one employee and on the records that touch a range of days. */
export interface NoveltyScope {
  employeeId?: string;
  /** Only records that overlap [from, to] (both included). */
  overlapping?: { from: string; to: string };
}

function scopeWhere(table: { employeeId: AnyPgColumn; startDate: AnyPgColumn; endDate: AnyPgColumn }, scope: NoveltyScope) {
  return and(
    scope.employeeId ? eq(table.employeeId, scope.employeeId) : undefined,
    scope.overlapping ? lte(table.startDate, scope.overlapping.to) : undefined,
    scope.overlapping ? gte(table.endDate, scope.overlapping.from) : undefined,
  );
}

export async function loadEmploymentSpan(employeeId: string): Promise<EmploymentSpan | null> {
  const [row] = await db.select({ hireDate: employees.hireDate, exitDate: employees.exitDate }).from(employees).where(eq(employees.id, employeeId)).limit(1);
  return row ?? null;
}

export async function loadHolidays(): Promise<HolidayRecord[]> {
  return db.select({ date: holidays.date, name: holidays.name, year: holidays.year, source: holidays.source }).from(holidays).orderBy(asc(holidays.date));
}

export async function loadIncapacities(scope: NoveltyScope = {}): Promise<IncapacityRecord[]> {
  return (await db.select().from(incapacities).where(scopeWhere(incapacities, scope)).orderBy(NEWEST(incapacities.startDate))).map(toIncapacity);
}

export async function loadLeaves(scope: NoveltyScope = {}): Promise<LeaveRecord[]> {
  return (await db.select().from(leaves).where(scopeWhere(leaves, scope)).orderBy(NEWEST(leaves.startDate))).map(toLeave);
}

export async function loadLicenses(scope: NoveltyScope = {}): Promise<LicenseRecord[]> {
  return (await db.select().from(licenses).where(scopeWhere(licenses, scope)).orderBy(NEWEST(licenses.startDate))).map(toLicense);
}

export async function loadVacations(scope: NoveltyScope = {}): Promise<VacationRecord[]> {
  return (await db.select().from(vacations).where(scopeWhere(vacations, scope)).orderBy(NEWEST(vacations.startDate))).map(toVacation);
}

export async function loadEntitlements(employeeId: string): Promise<EntitlementRecord[]> {
  return (await db.select().from(vacationEntitlements).where(eq(vacationEntitlements.employeeId, employeeId)).orderBy(asc(vacationEntitlements.year))).map(toEntitlement);
}

export async function loadPayrollOverrides(employeeId: string): Promise<PayrollOverrideRecord[]> {
  return (await db.select().from(payrollPeriods).where(eq(payrollPeriods.employeeId, employeeId)).orderBy(asc(payrollPeriods.periodKey))).map(toOverride);
}

/** The base-day adjustments of every employee for one quincena. */
export async function loadPayrollOverridesOfPeriod(periodKey: string): Promise<PayrollOverrideRecord[]> {
  return (await db.select().from(payrollPeriods).where(eq(payrollPeriods.periodKey, periodKey))).map(toOverride);
}

/** The storage path of an incapacity certificate, for the download route. */
export async function findCertificatePath(incapacityId: string): Promise<string | null> {
  const [row] = await db.select({ path: incapacities.certificatePath }).from(incapacities).where(eq(incapacities.id, incapacityId)).limit(1);
  return row?.path ?? null;
}

const num = (n: number) => String(n);

/** The value proposed for insert in an ON CONFLICT DO UPDATE. */
const sqlExcluded = (column: string) => sql.raw(`excluded."${column}"`);

export const noveltyRepository: NoveltyPorts = {
  findEmployeeSpan: loadEmploymentSpan,

  async loadHolidayDates() {
    const rows = await db.select({ date: holidays.date }).from(holidays);
    return new Set(rows.map((r) => r.date));
  },

  async findIncapacity(id) {
    const [row] = await db.select().from(incapacities).where(eq(incapacities.id, id)).limit(1);
    return row ? toIncapacity(row) : null;
  },
  async insertIncapacity(employeeId, values) {
    const [row] = await db.insert(incapacities).values({ employeeId, ...values }).returning({ id: incapacities.id });
    return row;
  },
  async updateIncapacity(id, values) {
    const rows = await db.update(incapacities).set({ ...values, updatedAt: new Date() }).where(eq(incapacities.id, id)).returning({ id: incapacities.id });
    return rows.length > 0;
  },
  async deleteIncapacity(id) {
    return (await db.delete(incapacities).where(eq(incapacities.id, id)).returning({ id: incapacities.id })).length > 0;
  },

  listLeaves: (employeeId) => loadLeaves({ employeeId }),
  async findLeave(id) {
    const [row] = await db.select().from(leaves).where(eq(leaves.id, id)).limit(1);
    return row ? toLeave(row) : null;
  },
  async insertLeave(employeeId, values) {
    const [row] = await db.insert(leaves).values({ employeeId, ...values, days: num(values.days) }).returning({ id: leaves.id });
    return row;
  },
  async updateLeave(id, values) {
    const rows = await db.update(leaves).set({ ...values, days: num(values.days), updatedAt: new Date() }).where(eq(leaves.id, id)).returning({ id: leaves.id });
    return rows.length > 0;
  },
  async deleteLeave(id) {
    return (await db.delete(leaves).where(eq(leaves.id, id)).returning({ id: leaves.id })).length > 0;
  },

  async findLicense(id) {
    const [row] = await db.select().from(licenses).where(eq(licenses.id, id)).limit(1);
    return row ? toLicense(row) : null;
  },
  async insertLicense(employeeId, values) {
    const [row] = await db.insert(licenses).values({ employeeId, ...values, days: num(values.days) }).returning({ id: licenses.id });
    return row;
  },
  async updateLicense(id, values) {
    const rows = await db.update(licenses).set({ ...values, days: num(values.days), updatedAt: new Date() }).where(eq(licenses.id, id)).returning({ id: licenses.id });
    return rows.length > 0;
  },
  async deleteLicense(id) {
    return (await db.delete(licenses).where(eq(licenses.id, id)).returning({ id: licenses.id })).length > 0;
  },

  listVacations: (employeeId) => loadVacations({ employeeId }),
  async findVacation(id) {
    const [row] = await db.select().from(vacations).where(eq(vacations.id, id)).limit(1);
    return row ? toVacation(row) : null;
  },
  async insertVacation(employeeId, values) {
    const [row] = await db.insert(vacations).values({ employeeId, ...values, days: num(values.days) }).returning({ id: vacations.id });
    return row;
  },
  async updateVacation(id, values) {
    const rows = await db.update(vacations).set({ ...values, days: num(values.days), updatedAt: new Date() }).where(eq(vacations.id, id)).returning({ id: vacations.id });
    return rows.length > 0;
  },
  async deleteVacation(id) {
    return (await db.delete(vacations).where(eq(vacations.id, id)).returning({ id: vacations.id })).length > 0;
  },

  listEntitlements: loadEntitlements,
  async upsertEntitlement(employeeId, year, days) {
    await db
      .insert(vacationEntitlements)
      .values({ employeeId, year, entitledDays: num(days) })
      .onConflictDoUpdate({ target: [vacationEntitlements.employeeId, vacationEntitlements.year], set: { entitledDays: num(days) } });
  },

  async upsertPayrollBase(employeeId, periodKey, baseDays) {
    await db
      .insert(payrollPeriods)
      .values({ employeeId, periodKey, baseDays: num(baseDays) })
      .onConflictDoUpdate({ target: [payrollPeriods.employeeId, payrollPeriods.periodKey], set: { baseDays: num(baseDays), updatedAt: new Date() } });
  },
  async deletePayrollBase(employeeId, periodKey) {
    await db.delete(payrollPeriods).where(and(eq(payrollPeriods.employeeId, employeeId), eq(payrollPeriods.periodKey, periodKey)));
  },

  async upsertHolidays(rows) {
    if (rows.length === 0) return;
    await db
      .insert(holidays)
      .values(rows.map((r) => ({ date: r.date, name: r.name, year: r.year, source: r.source })))
      .onConflictDoUpdate({ target: holidays.date, set: { name: sqlExcluded("name"), year: sqlExcluded("year"), source: sqlExcluded("source") } });
  },
};
