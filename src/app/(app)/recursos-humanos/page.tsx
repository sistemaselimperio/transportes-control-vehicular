import { requireHumanResourcesAccess } from "@/lib/session";
import { getDashboard } from "@/modules/human-resources/application/dashboard-queries";
import { DashboardView } from "@/modules/human-resources/ui/dashboard-view";

/** The section opens on its dashboard. */
export default async function Page() {
  await requireHumanResourcesAccess();
  return <DashboardView view={await getDashboard()} />;
}
