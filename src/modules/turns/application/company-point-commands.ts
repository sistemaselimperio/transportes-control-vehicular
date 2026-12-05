/**
 * Commands of the company points (puntos de la empresa) page. The public points belong to another app: they
 * are only read, and this app keeps their address and Maps link in its own table (created the first time one
 * gets data). Own points are created and deleted here. Permission is re-checked on every call.
 */
import { ForbiddenError } from "@/lib/permissions";
import { isShortMapsLink, parseMapsCoordinates } from "@/modules/clients/domain/maps-link";
import { mergePoints, normalizePointCode, type CompanyPointRow, type PublicPunto, type StoredPoint } from "../domain/company-point";
import { TurnError, type TurnActor } from "../domain/turn-rules";

/** The address and Maps data of a point. */
export interface PointInfo {
  address: string | null;
  mapsUrl: string | null;
  latitude: number | null;
  longitude: number | null;
}

/** An own point to create. */
export interface NewOwnPoint extends PointInfo {
  code: string;
  name: string;
}

/** What identifies a point to change: a stored row, or a public punto that may have no row yet. */
export type PointTarget = { id: number } | { puntoId: string };

export interface CompanyPointPorts {
  /** The active rows of `public.puntos` (read only). */
  listPublicPuntos(): Promise<PublicPunto[]>;
  listStoredPoints(): Promise<StoredPoint[]>;
  findPoint(id: number): Promise<StoredPoint | null>;
  /** Id of the row holding this normalized code, ignoring `exceptId`. */
  findPointIdByCode(code: string, exceptId?: number): Promise<number | null>;
  insertOwnPoint(values: NewOwnPoint & { createdBy: string }): Promise<void>;
  /** Creates the row of a public punto with its info, or updates it. `code` is the copy of its public code (null when it cannot be kept). */
  saveLinkedInfo(puntoId: string, code: string | null, info: PointInfo, createdBy: string): Promise<void>;
  /** False when no row has that id. */
  updatePoint(id: number, values: PointInfo & { name?: string }): Promise<boolean>;
  /** How many requests have a stop at the point. */
  countTurnsUsing(id: number): Promise<number>;
  /** False when no row has that id. */
  deletePoint(id: number): Promise<boolean>;
  /** The URL a short Maps link redirects to; null when it cannot be expanded. Never throws. */
  expandMapsLink(url: string): Promise<string | null>;
}

const GONE = "El punto ya no existe.";

const upper = (text: string | null) => text?.trim().toUpperCase() ?? "";

export function createCompanyPointCommands(ports: CompanyPointPorts) {
  function assertAccess(actor: TurnActor): void {
    if (!actor.canAdmin && !actor.requiresCompanyPoint) throw new ForbiddenError();
  }

  /** A short link carries no coordinates: they are read from the link it expands to, when it has them. */
  async function withCoordinates<T extends PointInfo>(input: T): Promise<T> {
    if (input.latitude !== null || !input.mapsUrl || !isShortMapsLink(input.mapsUrl)) return input;
    const expanded = await ports.expandMapsLink(input.mapsUrl);
    const coordinates = expanded ? parseMapsCoordinates(expanded) : null;
    return coordinates ? { ...input, ...coordinates } : input;
  }

  const infoOf = ({ address, mapsUrl, latitude, longitude }: PointInfo): PointInfo => ({ address, mapsUrl, latitude, longitude });

  return {
    /** Every active public punto with its stored info, plus the own points. */
    async list(actor: TurnActor): Promise<CompanyPointRow[]> {
      assertAccess(actor);
      const [publics, stored] = await Promise.all([ports.listPublicPuntos(), ports.listStoredPoints()]);
      return mergePoints(publics, stored);
    },

    /** Creates an own point: its code must be free among the own and the public points. */
    async createOwn(actor: TurnActor, input: NewOwnPoint): Promise<void> {
      assertAccess(actor);
      const code = normalizePointCode(input.code);
      if (code === null) throw new TurnError("El código no es válido: usa letras, números o guiones.");
      const taken = (await ports.findPointIdByCode(code)) !== null || (await ports.listPublicPuntos()).some((p) => upper(p.codigo) === code);
      if (taken) throw new TurnError(`Ya existe un punto con el código ${code}.`);
      const info = await withCoordinates(infoOf(input));
      await ports.insertOwnPoint({ code, name: input.name, ...info, createdBy: actor.userId });
    },

    /**
     * Sets the address and Maps link of a point (blank clears them). A public punto gets its row now when it
     * had none. The name only changes on an own point: the other app names the public ones.
     */
    async updateInfo(actor: TurnActor, target: PointTarget, input: PointInfo, name?: string): Promise<void> {
      assertAccess(actor);
      const info = await withCoordinates(infoOf(input));
      if ("puntoId" in target) {
        const punto = (await ports.listPublicPuntos()).find((p) => p.id === target.puntoId);
        if (!punto) throw new TurnError(GONE);
        const code = normalizePointCode(upper(punto.codigo));
        // The copy of the public code never blocks the save: a code another row already holds is simply not kept.
        const free = code !== null && (await ports.findPointIdByCode(code)) === null;
        await ports.saveLinkedInfo(punto.id, free ? code : null, info, actor.userId);
        return;
      }
      const point = await ports.findPoint(target.id);
      if (!point) throw new TurnError(GONE);
      const values = point.puntoId === null && name !== undefined ? { name, ...info } : info;
      if (!(await ports.updatePoint(point.id, values))) throw new TurnError(GONE);
    },

    /** Deletes an own point no request uses. A public point is never deleted: its info is cleared instead. */
    async remove(actor: TurnActor, id: number): Promise<void> {
      assertAccess(actor);
      const point = await ports.findPoint(id);
      if (!point) throw new TurnError(GONE);
      if (point.puntoId !== null) {
        throw new TurnError("Este punto viene de la otra aplicación y no se puede borrar; solo puedes quitar su dirección y su enlace.");
      }
      const uses = await ports.countTurnsUsing(id);
      if (uses > 0) throw new TurnError(`El punto tiene ${uses} ${uses === 1 ? "enturnamiento" : "enturnamientos"}; no se puede borrar.`);
      if (!(await ports.deletePoint(id))) throw new TurnError(GONE);
    },
  };
}

export type CompanyPointCommands = ReturnType<typeof createCompanyPointCommands>;
