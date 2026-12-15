import { getEmployeeSelectionSheets } from "@/modules/human-resources/application/report-queries";
import { humanResourcesRouteGuard } from "@/modules/human-resources/application/route-guard";
import { parseEmployeeFilters } from "@/modules/human-resources/domain/employee-list";
import { buildWorkbook, xlsxResponse } from "@/modules/human-resources/infrastructure/excel-workbook";

/** Employees as an Excel file: what the list shows (it reads the same filter parameters as the list). Only users with the human-resources flag. */
export async function GET(request: Request) {
  const denied = await humanResourcesRouteGuard();
  if (denied) return denied;

  const filters = parseEmployeeFilters(Object.fromEntries(new URL(request.url).searchParams.entries()));
  return xlsxResponse(await buildWorkbook(await getEmployeeSelectionSheets(filters)), "Empleados.xlsx");
}
