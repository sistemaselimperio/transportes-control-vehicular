import { notFound } from "next/navigation";
import { requireHumanResourcesAccess } from "@/lib/session";
import { getEmployeeDetail } from "@/modules/human-resources/application/hr-queries";
import { idSchema } from "@/modules/human-resources/application/hr-schemas";
import { EmployeeDetail } from "@/modules/human-resources/ui/employee-detail";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireHumanResourcesAccess();
  const { id } = await params;
  if (!idSchema.safeParse(id).success) notFound();
  const detail = await getEmployeeDetail(id);
  if (!detail) notFound();
  return <EmployeeDetail employee={detail.employee} terminations={detail.terminations} companies={detail.companies} today={detail.today} />;
}
