/** Pure logic of the stop forms (new request and edit): the drafts the user is filling, their checks and their order. No React here. */
import { isGoogleMapsLink } from "@/modules/clients/domain/maps-link";
import type { ClientLocationRow } from "@/modules/clients/domain/client-location";
import type { RemissionDraft } from "../application/remission-extractor";
import { matchClientByName } from "../domain/client-match";
import { matchPointByRemission, type CompanyPointRow } from "../domain/company-point";
import { normalizeRemissionNumber, parseWeightKg, tonsToKg } from "../domain/remission";
import { fincaWithoutMapsMessage, type StopRow } from "../domain/turn-stops";
import { formatWeightTons } from "./turn-view-model";

/** A client of the catalog with its fincas, as the pickers show them. */
export interface CatalogClient {
  id: number;
  name: string;
  locations: ClientLocationRow[];
}

/** A stop as the user is filling it: text fields as typed, nothing validated yet. */
export interface StopDraft {
  /** Stable id for React and the drag and drop; never sent to the server. */
  key: string;
  /** The saved stop; null for one that does not exist yet. */
  id: number | null;
  remissionNumber: string;
  address: string;
  /** An optional Google Maps link. */
  mapsUrl: string;
  /** Kilograms, as typed. */
  weightKg: string;
  /** The remission file uploaded for it; undefined on a saved stop keeps the file it has. */
  filePath?: string | null;
  /** The client picked in the catalog (only to narrow the finca list; the finca is what is saved). */
  clientId: number | null;
  clientLocationId: number | null;
  /**
   * The company point picked: `punto:<uuid>` (a public punto), `own:<id>` (an own point) or `row:<id>` (the
   * stored row of a stop whose point is not in the list any more). Only for users that must pick one.
   */
  pointKey: string | null;
  /** Cancelled in the edit form; kept in the list until saved. */
  cancelled: boolean;
  /** What the AI read, to mark the values the user changed afterwards; null for a manual or saved stop. */
  ai: RemissionDraft | null;
}

export function newStopDraft(key: string): StopDraft {
  return { key, id: null, remissionNumber: "", address: "", mapsUrl: "", weightKg: "", filePath: null, clientId: null, clientLocationId: null, pointKey: null, cancelled: false, ai: null };
}

/** What decides how the user picks the point of a stop. */
export interface PointChoice {
  /** Every stop must pick one. */
  requirePoint: boolean;
  points: readonly CompanyPointRow[];
}

/** The point whose code is the series of the remission number ("CUB-550" is "CUB"), as a key; null when none. */
export function pointKeyForRemission(remissionNumber: string, choice: PointChoice | undefined): string | null {
  return choice?.requirePoint ? (matchPointByRemission(remissionNumber, choice.points)?.key ?? null) : null;
}

/**
 * The draft of a freshly read remission. A user that requires the catalog gets the client preselected from
 * the printed name (matched in code); the finca is left for her to pick. A user that requires a company
 * point gets it preselected from the series of the remission number.
 */
export function draftFromReading(
  key: string,
  filePath: string | null,
  reading: RemissionDraft,
  clients: readonly CatalogClient[],
  requireLocation: boolean,
  point?: PointChoice,
): StopDraft {
  return {
    ...newStopDraft(key),
    remissionNumber: reading.remissionNumber,
    address: reading.address,
    weightKg: reading.weightKg,
    filePath,
    clientId: requireLocation ? matchClientByName(reading.clientName, clients) : null,
    pointKey: pointKeyForRemission(reading.remissionNumber, point),
    ai: reading,
  };
}

/** The picker key of the point of a saved stop: its entry in the list, else its stored row. Null without a point. */
function pointKeyOfStop(stop: StopRow, points: readonly CompanyPointRow[]): string | null {
  if (!stop.point) return null;
  const { pointId } = stop.point;
  return points.find((p) => p.id === pointId)?.key ?? `row:${pointId}`;
}

/** The form fields of a saved stop; its file stays as it is until the user replaces it. */
export function draftFromStop(key: string, stop: StopRow, points: readonly CompanyPointRow[] = []): StopDraft {
  return {
    ...newStopDraft(key),
    id: stop.id,
    remissionNumber: stop.remissionNumber ?? "",
    address: stop.destination ?? "",
    mapsUrl: stop.mapsUrl ?? "",
    weightKg: stop.weightTons === null ? "" : String(tonsToKg(stop.weightTons)),
    filePath: undefined,
    clientId: stop.location?.clientId ?? null,
    clientLocationId: stop.location?.locationId ?? null,
    pointKey: pointKeyOfStop(stop, points),
  };
}

/**
 * What is wrong with a stop before it joins the request, in words for the user; null when it is fine. A finca of
 * `clients` without a Google Maps link is refused; one not in the list is left to the server.
 */
export function stopDraftProblem(draft: StopDraft, requireLocation: boolean, requirePoint = false, clients: readonly CatalogClient[] = []): string | null {
  if (parseWeightKg(draft.weightKg) === null) return "Escribe el peso en kilos (hasta 100 toneladas).";
  if (requirePoint) {
    if (draft.pointKey === null) return "Elige el punto de la empresa.";
  } else if (requireLocation) {
    if (draft.clientId === null || draft.clientLocationId === null) return "Elige el cliente y la finca.";
  } else if (draft.clientLocationId === null && draft.address.trim() === "") {
    return "Escribe el lugar de entrega.";
  }
  if (draft.clientLocationId !== null) {
    const finca = clients.flatMap((c) => c.locations).find((l) => l.id === draft.clientLocationId);
    if (finca && (finca.mapsUrl ?? "").trim() === "") return fincaWithoutMapsMessage(finca.name);
  }
  const link = draft.mapsUrl.trim();
  if (link !== "" && !isGoogleMapsLink(link)) return "El enlace debe ser de Google Maps.";
  return null;
}

/** The remission number two active stops share (normalized), or null. */
export function duplicateRemission(drafts: readonly StopDraft[]): string | null {
  const seen = new Set<string>();
  for (const d of drafts) {
    if (d.cancelled) continue;
    const number = normalizeRemissionNumber(d.remissionNumber);
    if (number === null || d.remissionNumber.trim() === "") continue;
    if (seen.has(number)) return number;
    seen.add(number);
  }
  return null;
}

/** Moves the active stop `activeKey` to where `overKey` is; the same list when nothing moves (cancelled stops never do). */
export function reorderDrafts(drafts: readonly StopDraft[], activeKey: string, overKey: string): readonly StopDraft[] {
  const from = drafts.findIndex((d) => d.key === activeKey);
  const to = drafts.findIndex((d) => d.key === overKey);
  if (from < 0 || to < 0 || from === to || drafts[from].cancelled || drafts[to].cancelled) return drafts;
  const next = [...drafts];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

/** The fields an action takes for a picked point: the uuid of a public punto, or the id of a stored row. */
export function pointPayload(pointKey: string | null): { companyPointId: number | null; puntoId: string | null } {
  if (pointKey === null) return { companyPointId: null, puntoId: null };
  const [kind, value] = pointKey.split(":");
  if (kind === "punto") return { companyPointId: null, puntoId: value };
  return { companyPointId: Number(value), puntoId: null };
}

/** What an action takes for one stop. */
export function toStopPayload(d: StopDraft) {
  return {
    id: d.id,
    cancelled: d.cancelled,
    remissionNumber: d.remissionNumber,
    // A stop linked to a finca or a point keeps no address of its own.
    destination: d.clientLocationId === null && d.pointKey === null ? d.address : "",
    mapsUrl: d.mapsUrl,
    weightKg: d.weightKg,
    filePath: d.filePath,
    // A stop links at most one of finca / point: the point is what a user that requires one picks.
    clientLocationId: d.pointKey === null ? d.clientLocationId : null,
    ...pointPayload(d.pointKey),
  };
}

/** The two lines of a stop in the list: where it goes, and who / which remission / how heavy. */
export function stopCaption(draft: StopDraft, clients: readonly CatalogClient[], points: readonly CompanyPointRow[] = []): { title: string; detail: string } {
  const weight = formatWeightTons(draft.weightKg);
  const remission = draft.remissionNumber.trim();
  if (draft.pointKey !== null) {
    const point = points.find((p) => p.key === draft.pointKey);
    return { title: point?.label ?? "Punto de la empresa", detail: [remission, weight].filter((p): p is string => Boolean(p)).join(" · ") };
  }
  const client = clients.find((c) => c.id === draft.clientId);
  const finca = client?.locations.find((l) => l.id === draft.clientLocationId);
  if (draft.clientLocationId !== null || (client && draft.address.trim() === "")) {
    const detail = [client?.name, remission, weight].filter((p): p is string => Boolean(p)).join(" · ");
    return { title: finca?.name ?? "Finca sin elegir", detail };
  }
  const title = draft.address.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "Sin lugar";
  return { title, detail: [remission, weight].filter((p): p is string => Boolean(p)).join(" · ") };
}
