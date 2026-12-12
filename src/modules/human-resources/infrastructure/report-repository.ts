import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import type { DashboardEmployee } from "../domain/dashboard";
import type { ExportRow } from "../domain/employee-export";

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

/** The columns of the employee exports: the list ones plus the phone and the work place and schedule of the base export. */
export async function loadExportRows(): Promise<ExportRow[]> {
  return db
    .select({
      cedula: employees.cedula,
      fullName: employees.fullName,
      companyId: employees.companyId,
      position: employees.position,
      hireDate: employees.hireDate,
      contractType: employees.contractType,
      contractEndDate: employees.contractEndDate,
      exitDate: employees.exitDate,
      status: employees.status,
      phone: employees.phone,
      workLocation: employees.workLocation,
      workSchedule: employees.workSchedule,
    })
    .from(employees)
    .orderBy(asc(employees.fullName));
}
