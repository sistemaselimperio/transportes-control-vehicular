import { idSchema } from "@/modules/human-resources/application/hr-schemas";
import { getEmployeeSheet } from "@/modules/human-resources/application/report-queries";
import { humanResourcesRouteGuard } from "@/modules/human-resources/application/route-guard";
import { employeeFileName } from "@/modules/human-resources/domain/employee-export";
import { parseNoveltyYear } from "@/modules/human-resources/domain/novelty-filters";
import { buildWorkbook, xlsxResponse } from "@/modules/human-resources/infrastructure/excel-workbook";
import { todayInBogota } from "@/modules/shared/domain/dates";

/** The personal sheet of one employee (with bank and affiliation data) as Excel. Only users with the human-resources flag. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await humanResourcesRouteGuard();
  if (denied) return denied;

  const id = idSchema.safeParse((await params).id);
  if (!id.success) return Response.json({ error: "Empleado no encontrado" }, { status: 404 });

  const year = parseNoveltyYear(new URL(request.url).searchParams.get("anio") ?? undefined, todayInBogota());
  const sheet = await getEmployeeSheet(id.data, year);
  if (!sheet) return Response.json({ error: "Empleado no encontrado" }, { status: 404 });
  return xlsxResponse(await buildWorkbook(sheet.sheets), employeeFileName(sheet.cedula));
}
