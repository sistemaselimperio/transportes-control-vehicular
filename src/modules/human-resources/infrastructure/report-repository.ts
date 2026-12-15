import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import type { DashboardEmployee } from "../domain/dashboard";

const { employees } = schema;

/** What the dashboard reads of every employee (no bank or contact data). */
export async function loadDashboardEmployees(): Promise<DashboardEmployee[]> {
  return db
    .select({
      id: employees.id,
      fullName: employees.fullName,
      cedula: employees.cedula,
      position: employees.position,
      companyId: employees.companyId,
      hireDate: employees.hireDate,
      contractType: employees.contractType,
      contractEndDate: employees.contractEndDate,
      contractNote: employees.contractNote,
      exitDate: employees.exitDate,
      status: employees.status,
    })
    .from(employees)
    .orderBy(asc(employees.fullName));
}
