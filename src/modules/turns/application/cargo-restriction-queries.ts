import { todayInBogota, type IsoDate } from "@/modules/shared/domain/dates";
import { NO_RESTRICTIONS, restrictionReview, restrictionsByDate, type RestrictionData } from "../domain/cargo-restriction";
import { syncRestrictions } from "./cargo-restriction-sync";
import { loadBulletins, loadLastReading, restrictionSyncPorts } from "../infrastructure/cargo-restriction-repository";

/** Run after the page is sent: the first visit of the day reads the site, and the next load shows what is new. */
export async function refreshRestrictions(): Promise<void> {
  try {
    const result = await syncRestrictions(restrictionSyncPorts, todayInBogota());
    if (result) console.info("cargo restrictions read", result);
  } catch (e) {
    console.error("the cargo restrictions could not be refreshed", e);
  }
}

/** The restrictions from a day on. They are only a notice: a failure never breaks the page. */
export async function loadRestrictions({ from, today, canAdmin }: { from: IsoDate; today: IsoDate; canAdmin: boolean }): Promise<RestrictionData> {
  try {
    const [bulletins, lastReadOn] = await Promise.all([loadBulletins(from), loadLastReading()]);
    return { ...restrictionsByDate(bulletins, from), review: canAdmin ? restrictionReview({ bulletins, lastReadOn, today }) : [] };
  } catch (e) {
    console.error("the cargo restrictions could not be read", e);
    return canAdmin ? { ...NO_RESTRICTIONS, review: [{ url: null, text: "No se pudieron cargar las restricciones de carga. Consúltalas en la página del Ministerio de Transporte." }] } : NO_RESTRICTIONS;
  }
}
