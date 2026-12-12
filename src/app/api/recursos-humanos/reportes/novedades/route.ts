import { getPayrollReportSheets } from "@/modules/human-resources/application/report-queries";
import { humanResourcesRouteGuard } from "@/modules/human-resources/application/route-guard";
import { reportFileName } from "@/modules/human-resources/domain/period-labels";
import { parseReportParams } from "@/modules/human-resources/domain/report-params";
import { buildWorkbook, xlsxResponse } from "@/modules/human-resources/infrastructure/excel-workbook";
import { todayInBogota } from "@/modules/shared/domain/dates";

/** The payroll report of a quincena as Excel, one sheet per company. Only users with the human-resources flag. */
export async function GET(request: Request) {
  const denied = await humanResourcesRouteGuard();
  if (denied) return denied;

  const params = parseReportParams(Object.fromEntries(new URL(request.url).searchParams.entries()), todayInBogota());
  const sheets = await getPayrollReportSheets(params);
  if (sheets.length === 0) return Response.json({ error: "Selecciona al menos una empresa" }, { status: 400 });
  return xlsxResponse(await buildWorkbook(sheets), reportFileName(params.periodKey));
}
