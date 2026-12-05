/**
 * Company points (puntos de la empresa): the destinations of the transfers. Most of them belong to another
 * app (`public.puntos`, read only); this app adds the address and Maps data in `transportes.company_points`
 * and may have points of its own. Pure helpers shared by the commands, the pages and the pickers.
 */
import { normalizeRemissionNumber } from "./remission";

/** A row of `public.puntos` as this app reads it (never written). */
export interface PublicPunto {
  id: string;
  /** Display name, e.g. "CUB — Cucaita". */
  nombre: string;
  /** Short code, e.g. "CUB"; null when the other app left it empty. */
  codigo: string | null;
  esInterna: boolean;
}

/** A row of `transportes.company_points`. */
export interface StoredPoint {
  id: number;
  /** `public.puntos.id`; null for a point of this app only. */
  puntoId: string | null;
  code: string | null;
  name: string | null;
  address: string | null;
  mapsUrl: string | null;
  latitude: number | null;
  longitude: number | null;
}

/** What the pickers and the page know of a point, public or own. */
export interface CompanyPointRow {
  /** Stable key for lists and pickers: `punto:<uuid>` for a public punto, `own:<id>` for an own point. */
  key: string;
  /** `company_points.id`; null while a public punto has no row of its own yet. */
  id: number | null;
  puntoId: string | null;
  code: string | null;
  /** The name of an own point; null for a public punto (the other app names it). */
  name: string | null;
  /** "CUB — Cucaita"; for an own point "<CODE> — <name>". */
  label: string;
  address: string | null;
  mapsUrl: string | null;
  latitude: number | null;
  longitude: number | null;
  /** Created in this app (can be deleted when no stop uses it). */
  own: boolean;
  /** An internal point of the other app (shown like any other). */
  isInternal: boolean;
}

/** The point of a stop as every screen reads it. */
export interface StopPoint {
  /** `company_points.id`. */
  pointId: number;
  label: string;
  address: string | null;
  mapsUrl: string | null;
  latitude: number | null;
  longitude: number | null;
}

export const POINT_CODE_MAX = 20;
export const POINT_NAME_MAX = 80;
export const POINT_ADDRESS_MAX = 200;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether the text has the shape of a uuid (the ids of `public.puntos`). */
export function isUuid(text: string): boolean {
  return UUID.test(text);
}

const CODE_CHARACTERS = /^[A-Z0-9-]+$/;

/** A code as stored: trimmed and upper case ("cub" is "CUB"). Null when blank, too long or not letters, digits and dashes. */
export function normalizePointCode(raw: string): string | null {
  const code = raw.trim().toUpperCase();
  if (code === "" || code.length > POINT_CODE_MAX || !CODE_CHARACTERS.test(code)) return null;
  return code;
}

/** The label of a point: the public name when it is linked, else "<CODE> — <name>". */
export function pointLabel({ punto, code, name }: { punto: Pick<PublicPunto, "nombre"> | null; code: string | null; name: string | null }): string {
  if (punto) return punto.nombre;
  if (code && name) return `${code} — ${name}`;
  return code ?? name ?? "Punto sin nombre";
}

const upper = (text: string | null) => (text?.trim().toUpperCase() ? text.trim().toUpperCase() : null);

/**
 * Every active public punto (with the info stored for it, when it has a row) plus the own points, by label.
 * A stored row linked to a punto that is gone or inactive is left out.
 */
export function mergePoints(publics: readonly PublicPunto[], stored: readonly StoredPoint[]): CompanyPointRow[] {
  const byPunto = new Map(stored.flatMap((s) => (s.puntoId === null ? [] : [[s.puntoId, s] as const])));
  const rows: CompanyPointRow[] = publics.map((p) => {
    const row = byPunto.get(p.id) ?? null;
    return {
      key: `punto:${p.id}`,
      id: row?.id ?? null,
      puntoId: p.id,
      code: upper(p.codigo) ?? row?.code ?? null,
      name: null,
      label: pointLabel({ punto: p, code: null, name: null }),
      address: row?.address ?? null,
      mapsUrl: row?.mapsUrl ?? null,
      latitude: row?.latitude ?? null,
      longitude: row?.longitude ?? null,
      own: false,
      isInternal: p.esInterna,
    };
  });
  for (const s of stored) {
    if (s.puntoId !== null) continue;
    rows.push({
      key: `own:${s.id}`,
      id: s.id,
      puntoId: null,
      code: s.code,
      name: s.name,
      label: pointLabel({ punto: null, code: s.code, name: s.name }),
      address: s.address,
      mapsUrl: s.mapsUrl,
      latitude: s.latitude,
      longitude: s.longitude,
      own: true,
      isInternal: false,
    });
  }
  return rows.sort((a, b) => a.label.localeCompare(b.label, "es"));
}

/** The series of a remission number ("CUB-550" is "CUB"); null when the number has none. */
export function remissionSeries(raw: string): string | null {
  const number = normalizeRemissionNumber(raw);
  if (number === null) return null;
  const dash = number.indexOf("-");
  return dash > 0 ? number.slice(0, dash) : null;
}

/** The point whose code is the series of the remission number (case ignored); null when none, or more than one, has it. */
export function matchPointByRemission(raw: string, points: readonly CompanyPointRow[]): CompanyPointRow | null {
  const series = remissionSeries(raw);
  if (series === null) return null;
  const matches = points.filter((p) => upper(p.code) === series);
  return matches.length === 1 ? matches[0] : null;
}

/** What the Maps data of a point gives: coordinates (exact), a pasted link, or nothing. */
export function mapsStatus(point: Pick<CompanyPointRow, "mapsUrl" | "latitude" | "longitude">): "coordinates" | "link" | "none" {
  if (point.latitude !== null && point.longitude !== null) return "coordinates";
  return point.mapsUrl ? "link" : "none";
}
