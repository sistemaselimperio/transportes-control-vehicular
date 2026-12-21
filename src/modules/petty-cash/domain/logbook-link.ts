/**
 * The petty-cash expenses that can be sent to the maintenance logbook ("bitácora"), and the answer
 * to the "possible duplicate" question. Pure: no database, no UI.
 */

/** The kinds of maintenance the logbook knows (the `service_kind` enum). */
export const SERVICE_KINDS = ["PREVENTIVE", "CORRECTIVE"] as const;
export type ServiceKind = (typeof SERVICE_KINDS)[number];

export interface LogbookLinkCandidate {
  /** The expense points at a vehicle of the fleet (not free text). */
  fleetVehicle: boolean;
  value: number | null;
}

/** Why the expense cannot go to the logbook (user copy), or null when it can. Sold vehicles are checked apart. */
export function logbookLinkBlocker(c: LogbookLinkCandidate): string | null {
  if (!c.fleetVehicle) return "Elige un vehículo de la flota para enviarlo a la bitácora.";
  if (c.value === null || c.value <= 0) return "El gasto necesita un valor para enviarlo a la bitácora.";
  return null;
}

/** Start of the note that marks a logbook entry as one of several of the same expense. */
export const SHARED_NOTE_PREFIX = "Compartido con ";

/** The note of the entry of a vehicle: the other plates the expense was shared with, or null when it was not. */
export function sharedNote(otherPlates: readonly string[]): string | null {
  return otherPlates.length === 0 ? null : `${SHARED_NOTE_PREFIX}${otherPlates.join(", ")}`;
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
