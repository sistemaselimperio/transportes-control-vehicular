import { getEmployeeBaseSheets, getEmployeeSelectionSheets } from "@/modules/human-resources/application/report-queries";
import { humanResourcesRouteGuard } from "@/modules/human-resources/application/route-guard";
import { parseEmployeeFilters } from "@/modules/human-resources/domain/employee-list";
import { buildWorkbook, xlsxResponse } from "@/modules/human-resources/infrastructure/excel-workbook";

/**
 * Employees as an Excel file. `?tipo=seleccion` exports what the list shows (it reads the same filter
 * parameters as the list); anything else exports the whole base. Only users with the human-resources flag.
 */
export async function GET(request: Request) {
  const denied = await humanResourcesRouteGuard();
  if (denied) return denied;

  const params = new URL(request.url).searchParams;
  if (params.get("tipo") === "seleccion") {
    const filters = parseEmployeeFilters(Object.fromEntries(params.entries()));
    return xlsxResponse(await buildWorkbook(await getEmployeeSelectionSheets(filters)), "Empleados_filtrados.xlsx");
  }
  return xlsxResponse(await buildWorkbook(await getEmployeeBaseSheets()), "Empleados_El_Imperio.xlsx");
}
