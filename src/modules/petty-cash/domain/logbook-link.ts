/**
 * The petty-cash expenses that can be sent to the maintenance logbook ("bitácora"), and the answer
 * to the "possible duplicate" question. Pure: no database, no UI.
 */
import type { IsoDate } from "@/modules/shared/domain/dates";

/**
 * Rollout cutoff: only expenses of ledgers dated on or after this day can be sent to the logbook
 * (new expenses plus planilla 24 onward); older ledgers were never meant to feed it.
 */
export const LOGBOOK_LINK_START_DATE: IsoDate = "2026-12-15";

/** The kinds of maintenance the logbook knows (the `service_kind` enum). */
export const SERVICE_KINDS = ["PREVENTIVE", "CORRECTIVE"] as const;
export type ServiceKind = (typeof SERVICE_KINDS)[number];

export interface LogbookLinkCandidate {
  ledgerDate: IsoDate;
  /** The expense points at a vehicle of the fleet (not free text). */
  fleetVehicle: boolean;
  value: number | null;
  needsReview: boolean;
}

/** Why the expense cannot go to the logbook (user copy), or null when it can. Sold vehicles are checked apart. */
export function logbookLinkBlocker(c: LogbookLinkCandidate): string | null {
  if (c.ledgerDate < LOGBOOK_LINK_START_DATE) return "Esta planilla es anterior al envío a la bitácora.";
  if (!c.fleetVehicle) return "Elige un vehículo de la flota para enviarlo a la bitácora.";
  if (c.value === null || c.value <= 0) return "El gasto necesita un valor para enviarlo a la bitácora.";
  if (c.needsReview) return "Revisa el gasto antes de enviarlo a la bitácora.";
  return null;
}

/** What to do with an unlinked logbook entry that looks like the expense: link it, or create a new one anyway. */
export type LogbookDuplicateAnswer = { action: "create" } | { action: "link"; serviceId: number };

/** Reads the form value: "" (not asked yet), "create" or "link:<id>". Anything else counts as not asked. */
export function parseLogbookDuplicate(raw: string): LogbookDuplicateAnswer | null {
  if (raw === "create") return { action: "create" };
  const match = /^link:(\d{1,10})$/.exec(raw);
  const serviceId = match ? Number(match[1]) : 0;
  return serviceId > 0 ? { action: "link", serviceId } : null;
}
