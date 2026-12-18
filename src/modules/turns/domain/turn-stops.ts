/**
 * The stops of a turn request: one vehicle, N ordered stops ("paradas"), each with its own remission, place
 * and weight. A stop is linked to a finca of the clients catalog, to a company point, or carries its own address. The
 * request's weight is the sum of its ACTIVE stops. Pure helpers shared by the commands, the board and the UI.
 */

import type { StopPoint } from "./company-point";

export const STOP_STATUSES = ["activa", "cancelada"] as const;
export type StopStatus = (typeof STOP_STATUSES)[number];

/** Google Maps routes accept at most 9 waypoints. */
export const MAX_STOPS = 9;

/** The finca (and its client) a stop is linked to: read from the catalog, never copied into the stop. */
export interface StopLocation {
  clientId: number;
  clientName: string;
  locationId: number;
  locationName: string;
  address: string | null;
  mapsUrl: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface StopRow {
  id: number;
  /** 1..N; the active stops come first, the cancelled ones after them. */
  position: number;
  status: StopStatus;
  /** The normalized remission number ("CEM-320"). */
  remissionNumber: string | null;
  /** The address typed or read from the remission; null when the stop is linked to a finca. */
  destination: string | null;
  /** A Google Maps link pasted by the user (optional). */
  mapsUrl: string | null;
  /** Tons; null on old requests. */
  weightTons: number | null;
  hasFile: boolean;
  location: StopLocation | null;
  /** The company point the stop is linked to, read from its tables; null when it is not linked to one. */
  point: StopPoint | null;
}

/** The active stops in the order the vehicle visits them. */
export function activeStops<T extends Pick<StopRow, "status" | "position">>(stops: readonly T[]): T[] {
  return stops.filter((s) => s.status === "activa").sort((a, b) => a.position - b.position);
}

/** The total tons of the active stops (three decimals); null when none of them has a weight. */
export function totalWeightTons(stops: ReadonlyArray<Pick<StopRow, "status" | "weightTons" | "position">>): number | null {
  const weights = activeStops(stops).flatMap((s) => (s.weightTons === null ? [] : [s.weightTons]));
  if (weights.length === 0) return null;
  return Math.round(weights.reduce((sum, w) => sum + w, 0) * 1000) / 1000;
}

type PlaceStop = Pick<StopRow, "destination" | "location" | "point">;

/**
 * The text that places a stop on a map: the address of its company point or finca (their name when they
 * have none) or the address typed for the stop.
 */
export function stopPlaceText(stop: PlaceStop): string {
  if (stop.point) return stop.point.address?.trim() || stop.point.label;
  if (stop.location) return stop.location.address?.trim() || stop.location.locationName;
  return stop.destination?.trim() ?? "";
}

/** What the table shows for a stop: the point label, the finca name, or the address. */
export function stopLabel(stop: PlaceStop): string {
  if (stop.point) return stop.point.label;
  return stop.location ? stop.location.locationName : (stop.destination?.trim() ?? "");
}

/** Company point ("CUB — Cucaita"), client and finca ("Agro El Rosal · Finca La Y"), or the address. */
export function stopTitle(stop: PlaceStop): string {
  if (stop.point) return stop.point.label;
  return stop.location ? `${stop.location.clientName} · ${stop.location.locationName}` : (stop.destination?.trim() ?? "");
}

/** The flat fields the board keeps for a whole request, derived from its stops. */
export interface StopsSummary {
  /** The place of the first active stop; blank without stops. */
  destination: string;
  /** The remission number of the first active stop. */
  remissionNumber: string | null;
  /** The total of the active stops. */
  weightTons: number | null;
  /** Some active stop has a remission file. */
  hasFile: boolean;
}

export function summarizeStops(stops: readonly StopRow[]): StopsSummary {
  const active = activeStops(stops);
  const first = active[0];
  return {
    destination: first ? stopPlaceText(first) : "",
    remissionNumber: first?.remissionNumber ?? null,
    weightTons: totalWeightTons(stops),
    hasFile: active.some((s) => s.hasFile),
  };
}

/**
 * The "Lugar" cell: the first active stop numbered ("1. Finca La Y"), the address of its company point when it
 * has one, and how many more stops follow.
 */
export function lugarSummary(stops: readonly StopRow[]): { primary: string; secondary: string | null; extra: number; extraLabel: string | null } {
  const active = activeStops(stops);
  const first = active[0];
  if (!first) return { primary: "", secondary: null, extra: 0, extraLabel: null };
  const extra = active.length - 1;
  return {
    primary: `1. ${stopLabel(first)}`,
    secondary: first.point?.address?.trim() || null,
    extra,
    extraLabel: extra === 0 ? null : `+${extra} ${extra === 1 ? "parada" : "paradas"}`,
  };
}

/** Positions 1..N: the active stops in the given order first, the cancelled ones after them in their order. */
export function renumberStops<T extends { status: StopStatus }>(stops: readonly T[]): Array<T & { position: number }> {
  const ordered = [...stops.filter((s) => s.status === "activa"), ...stops.filter((s) => s.status !== "activa")];
  return ordered.map((s, i) => ({ ...s, position: i + 1 }));
}

/** The toast for a stop whose finca has no Google Maps link: the driver needs it to get there. */
export function fincaWithoutMapsMessage(name: string): string {
  return `La finca "${name}" no tiene enlace de Google Maps. Agrégalo en Clientes antes de enturnar.`;
}
