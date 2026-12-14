import type { Metadata } from "next";
import { requireHumanResourcesAccess } from "@/lib/session";
import { getEmployeeList, getImportHistory } from "@/modules/human-resources/application/hr-queries";
import { parseEmployeeFilters } from "@/modules/human-resources/domain/employee-list";
import { EmployeesView } from "@/modules/human-resources/ui/employees-view";

export const metadata: Metadata = { title: "Empleados" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireHumanResourcesAccess();
  const filters = parseEmployeeFilters(await searchParams);
  const [list, batches] = await Promise.all([getEmployeeList(filters), getImportHistory()]);
  return <EmployeesView rows={list.rows} total={list.total} companies={list.companies} filters={filters} today={list.today} batches={batches} />;
}
