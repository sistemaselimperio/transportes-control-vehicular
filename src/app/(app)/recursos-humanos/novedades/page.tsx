import type { Metadata } from "next";
import { requireHumanResourcesAccess } from "@/lib/session";
import { getNoveltiesOverview } from "@/modules/human-resources/application/novelty-queries";
import { parseNoveltyFilters } from "@/modules/human-resources/domain/novelty-filters";
import { todayInBogota } from "@/modules/shared/domain/dates";
import { NoveltiesView } from "@/modules/human-resources/ui/novelties-view";

export const metadata: Metadata = { title: "Novedades" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireHumanResourcesAccess();
  const filters = parseNoveltyFilters(await searchParams, todayInBogota());
  return <NoveltiesView overview={await getNoveltiesOverview(filters)} />;
}
