import type { Metadata } from "next";
import { requireHumanResourcesAccess } from "@/lib/session";
import { getSettingsView } from "@/modules/human-resources/application/settings-queries";
import { SettingsView } from "@/modules/human-resources/ui/settings-view";

export const metadata: Metadata = { title: "Configuración" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireHumanResourcesAccess();
  const { anio } = await searchParams;
  return <SettingsView view={await getSettingsView(anio)} />;
}
