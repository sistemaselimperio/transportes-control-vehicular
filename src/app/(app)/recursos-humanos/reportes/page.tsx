import { requireHumanResourcesAccess } from "@/lib/session";
import { getPayrollReport } from "@/modules/human-resources/application/report-queries";
import { parseReportParams } from "@/modules/human-resources/domain/report-params";
import { ReportsView } from "@/modules/human-resources/ui/reports-view";
import { todayInBogota } from "@/modules/shared/domain/dates";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireHumanResourcesAccess();
  const params = parseReportParams(await searchParams, todayInBogota());
  return <ReportsView view={await getPayrollReport(params)} />;
}
