import { requireCompanyPointsAccess } from "@/lib/session";
import { getCompanyPointsPage } from "@/modules/turns/application/company-point-queries";
import { CompanyPointsView } from "@/modules/turns/ui/company-points-view";

export default async function Page() {
  await requireCompanyPointsAccess();
  const points = await getCompanyPointsPage();
  return <CompanyPointsView points={points} />;
}
