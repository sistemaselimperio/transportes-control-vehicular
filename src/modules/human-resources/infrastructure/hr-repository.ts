import { and, asc, desc, eq, getTableColumns, gte, inArray, lte } from "drizzle-orm";
import { db, schema } from "@/db";
import type { HumanResourcesPorts } from "../application/hr-commands";
import type { CompanyOption, EmployeeRecord, ImportBatchRecord, TerminationRecord } from "../domain/employee";
import type { EmployeeListRow } from "../domain/employee-list";

const { employees, companies, terminations, importBatches } = schema;

/** How many past imports the import screen lists. */
const BATCH_HISTORY = 20;

export async function loadCompanies(): Promise<CompanyOption[]> {
  return db.select({ id: companies.id, name: companies.name }).from(companies).orderBy(asc(companies.name));
}

/** The columns of the list: no bank or contact data, which only the detail page loads. */
export async function loadEmployeeList(): Promise<EmployeeListRow[]> {
  return db
    .select({
      id: employees.id,
      cedula: employees.cedula,
      fullName: employees.fullName,
      companyId: employees.companyId,
      position: employees.position,
      hireDate: employees.hireDate,
      contractStartDate: employees.contractStartDate,
      contractType: employees.contractType,
      contractEndDate: employees.contractEndDate,
      exitDate: employees.exitDate,
      status: employees.status,
    })
    .from(employees)
    .orderBy(asc(employees.fullName));
}

export async function loadEmployee(id: string): Promise<EmployeeRecord | null> {
  // Every column except the timestamps, which the screens do not need.
  const { createdAt: _created, updatedAt: _updated, ...columns } = getTableColumns(employees);
  void _created;
  void _updated;
  const [row] = await db.select(columns).from(employees).where(eq(employees.id, id)).limit(1);
  return row ?? null;
}

export async function loadTerminations(employeeId: string): Promise<TerminationRecord[]> {
  const rows = await db.select().from(terminations).where(eq(terminations.employeeId, employeeId)).orderBy(desc(terminations.exitDate), desc(terminations.createdAt));
  return rows.map((r) => ({ id: r.id, employeeId: r.employeeId, type: r.type as TerminationRecord["type"], exitDate: r.exitDate, reason: r.reason, settlementPaid: r.settlementPaid, notes: r.notes }));
}

/** Every employee's retirements, newest first; `range` keeps only the ones whose exit date falls inside it. */
export async function loadAllTerminations(range?: { from: string; to: string }): Promise<TerminationRecord[]> {
  const rows = await db
    .select()
    .from(terminations)
    .where(range ? and(gte(terminations.exitDate, range.from), lte(terminations.exitDate, range.to)) : undefined)
    .orderBy(desc(terminations.exitDate), desc(terminations.createdAt));
  return rows.map((r) => ({ id: r.id, employeeId: r.employeeId, type: r.type as TerminationRecord["type"], exitDate: r.exitDate, reason: r.reason, settlementPaid: r.settlementPaid, notes: r.notes }));
}

export async function loadImportBatches(): Promise<ImportBatchRecord[]> {
  return db
    .select({
      id: importBatches.id,
      fileName: importBatches.fileName,
      totalRows: importBatches.totalRows,
      createdCount: importBatches.createdCount,
      updatedCount: importBatches.updatedCount,
      errorCount: importBatches.errorCount,
      createdAt: importBatches.createdAt,
    })
    .from(importBatches)
    .orderBy(desc(importBatches.createdAt))
    .limit(BATCH_HISTORY);
}

export const humanResourcesRepository: HumanResourcesPorts = {
  listCompanies: loadCompanies,

  async findEmployeeIdByCedula(cedula) {
    const [row] = await db.select({ id: employees.id }).from(employees).where(eq(employees.cedula, cedula)).limit(1);
    return row?.id ?? null;
  },

  async insertEmployee(values) {
    const [row] = await db.insert(employees).values(values).returning({ id: employees.id });
    return row;
  },

  async updateEmployee(id, values) {
    const rows = await db.update(employees).set({ ...values, updatedAt: new Date() }).where(eq(employees.id, id)).returning({ id: employees.id });
    return rows.length > 0;
  },

  async findEmployeeForTermination(id) {
    const [row] = await db.select({ status: employees.status, hireDate: employees.hireDate }).from(employees).where(eq(employees.id, id)).limit(1);
    return row ?? null;
  },

  async registerTermination(employeeId, values) {
    await db.transaction(async (tx) => {
      await tx.insert(terminations).values({ employeeId, ...values });
      await tx.update(employees).set({ status: "retirado", exitDate: values.exitDate, updatedAt: new Date() }).where(eq(employees.id, employeeId));
    });
  },

  async findExistingCedulas(cedulas) {
    if (cedulas.length === 0) return new Set();
    const rows = await db.select({ cedula: employees.cedula }).from(employees).where(inArray(employees.cedula, [...cedulas]));
    return new Set(rows.map((r) => r.cedula));
  },

  async applyImport(plan) {
    return db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: employees.id, cedula: employees.cedula })
        .from(employees)
        .where(inArray(employees.cedula, plan.rows.map((r) => r.insert.cedula)));
      const idByCedula = new Map(existing.map((e) => [e.cedula, e.id]));

      const toInsert = [];
      let updated = 0;
      for (const row of plan.rows) {
        const id = idByCedula.get(row.insert.cedula);
        if (id) {
          await tx.update(employees).set({ ...row.update, updatedAt: new Date() }).where(eq(employees.id, id));
          updated++;
        } else {
          toInsert.push(row.insert);
        }
      }
      if (toInsert.length > 0) await tx.insert(employees).values(toInsert);

      await tx.insert(importBatches).values({
        fileName: plan.batch.fileName,
        totalRows: plan.batch.totalRows,
        createdCount: toInsert.length,
        updatedCount: updated,
        errorCount: plan.batch.errorCount,
        errors: plan.batch.issues,
        createdBy: plan.batch.createdBy,
      });
      return { created: toInsert.length, updated };
    });
  },
};
