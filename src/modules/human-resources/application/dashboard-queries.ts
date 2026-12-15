/**
 * Read of the dashboard. Never cached: every read re-checks the `hasHumanResources` flag. The alerts
 * are computed here, on the server, from the rows of the whole company.
 */
import { requireHumanResources } from "@/lib/session";
import { todayInBogota } from "@/modules/shared/domain/dates";
import { buildDashboard, type Dashboard } from "../domain/dashboard";
import { loadCompanies } from "../infrastructure/hr-repository";
import { loadIncapacities, loadVacations } from "../infrastructure/novelty-repository";
import { loadDashboardEmployees } from "../infrastructure/report-repository";

export interface DashboardView {
  today: string;
  dashboard: Dashboard;
  companyNames: Record<string, string>;
}

export async function getDashboard(): Promise<DashboardView> {
  await requireHumanResources();
  const [employees, companies, incapacities, vacations] = await Promise.all([loadDashboardEmployees(), loadCompanies(), loadIncapacities(), loadVacations()]);
  const today = todayInBogota();
  return {
    today,
    dashboard: buildDashboard({ today, employees, incapacities, vacations }),
    companyNames: Object.fromEntries(companies.map((c) => [c.id, c.name])),
  };
}
