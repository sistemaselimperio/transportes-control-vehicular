/**
 * Reads of human resources. Never cached: every read re-checks the `hasHumanResources` flag of the
 * session user. The list carries no bank or contact data; only the detail loads a whole employee.
 */
import { requireHumanResources } from "@/lib/session";
import { todayInBogota } from "@/modules/shared/domain/dates";
import type { CompanyOption, EmployeeRecord, ImportBatchRecord, TerminationRecord } from "../domain/employee";
import { filterEmployees, type EmployeeFilters, type EmployeeListRow } from "../domain/employee-list";
import { loadCompanies, loadEmployee, loadEmployeeList, loadImportBatches, loadTerminations } from "../infrastructure/hr-repository";

export interface EmployeeListView {
  /** The employees that pass the filters. */
  rows: EmployeeListRow[];
  /** All employees, before filtering. */
  total: number;
  companies: CompanyOption[];
  today: string;
}

export async function getEmployeeList(filters: EmployeeFilters): Promise<EmployeeListView> {
  await requireHumanResources();
  const [all, companies] = await Promise.all([loadEmployeeList(), loadCompanies()]);
  const today = todayInBogota();
  return { rows: filterEmployees(all, filters, today), total: all.length, companies, today };
}

export interface EmployeeDetailView {
  employee: EmployeeRecord;
  terminations: TerminationRecord[];
  companies: CompanyOption[];
  today: string;
}

/** One employee with the data of the detail page; null when it does not exist. */
export async function getEmployeeDetail(id: string): Promise<EmployeeDetailView | null> {
  await requireHumanResources();
  const [employee, terminations, companies] = await Promise.all([loadEmployee(id), loadTerminations(id), loadCompanies()]);
  if (!employee) return null;
  return { employee, terminations, companies, today: todayInBogota() };
}

export async function getImportHistory(): Promise<ImportBatchRecord[]> {
  await requireHumanResources();
  return loadImportBatches();
}
