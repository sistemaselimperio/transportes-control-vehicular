import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireHumanResourcesAccess } from "@/lib/session";
import { getEmployeeDetail } from "@/modules/human-resources/application/hr-queries";
import { idSchema } from "@/modules/human-resources/application/hr-schemas";
import { getEmployeeNovelties } from "@/modules/human-resources/application/novelty-queries";
import { parseEmployeeTab } from "@/modules/human-resources/domain/employee-detail-tabs";
import { parseNoveltyYear } from "@/modules/human-resources/domain/novelty-filters";
import { EmployeeDetail } from "@/modules/human-resources/ui/employee-detail";

export const metadata: Metadata = { title: "Empleado" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireHumanResourcesAccess();
  const { id } = await params;
  if (!idSchema.safeParse(id).success) notFound();
  const detail = await getEmployeeDetail(id);
  if (!detail) notFound();
  const query = await searchParams;
  const novelties = await getEmployeeNovelties(id, parseNoveltyYear(query.anio, detail.today));
  if (!novelties) notFound();
  return <EmployeeDetail employee={detail.employee} terminations={detail.terminations} companies={detail.companies} today={detail.today} novelties={novelties} initialTab={parseEmployeeTab(query.tab)} />;
}
