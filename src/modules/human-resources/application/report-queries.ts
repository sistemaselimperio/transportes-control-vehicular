/**
 * Reads of the employee Excel exports. Never cached: every read re-checks the `hasHumanResources` flag.
 */
import { requireHumanResources } from "@/lib/session";
import { todayInBogota } from "@/modules/shared/domain/dates";
import { employeeSheet, selectionSheet } from "../domain/employee-export";
import { filterEmployees, type EmployeeFilters } from "../domain/employee-list";
import type { SheetSpec } from "../domain/sheet-blocks";
import { loadCompanies, loadEmployee, loadEmployeeList } from "../infrastructure/hr-repository";
import { getEmployeeNovelties } from "./novelty-queries";

/** "Exportar" of the employee list: the employees the filters leave. */
export async function getEmployeeSelectionSheets(filters: EmployeeFilters): Promise<SheetSpec[]> {
  await requireHumanResources();
  const [all, companies] = await Promise.all([loadEmployeeList(), loadCompanies()]);
  return selectionSheet(filterEmployees(all, filters, todayInBogota()), companies);
}

/** The personal sheet of one employee with the quincenas of a year; null when the employee does not exist. */
export async function getEmployeeSheet(employeeId: string, year: number): Promise<{ cedula: string; sheets: SheetSpec[] } | null> {
  await requireHumanResources();
  const [employee, novelties] = await Promise.all([loadEmployee(employeeId), getEmployeeNovelties(employeeId, year)]);
  if (!employee || !novelties) return null;
  return {
    cedula: employee.cedula,
    sheets: [
      employeeSheet({
        employee,
        year,
        quincenas: novelties.quincenas,
        vacationRows: novelties.vacationSummary.rows,
      }),
    ],
  };
}
