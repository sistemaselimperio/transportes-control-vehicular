/** Reads of the company points page. Not cached: the guard runs on every call. */
import { requireCompanyPoints } from "@/lib/session";
import type { CompanyPointRow } from "../domain/company-point";
import { companyPointRepository } from "../infrastructure/company-point-repository";
import { createCompanyPointCommands } from "./company-point-commands";
import { turnActorOf } from "./turn-actor";

const commands = createCompanyPointCommands(companyPointRepository);

/** Every active public punto with its info, plus the own points, for who may manage them. */
export async function getCompanyPointsPage(): Promise<CompanyPointRow[]> {
  const session = await requireCompanyPoints();
  return commands.list(turnActorOf(session));
}
