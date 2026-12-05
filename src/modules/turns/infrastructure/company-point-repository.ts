import { asc, countDistinct, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { expandMapsLink } from "@/modules/clients/infrastructure/maps-link-expander";
import type { CompanyPointPorts } from "../application/company-point-commands";
import { isUuid, mergePoints, normalizePointCode, type CompanyPointRow, type PublicPunto, type StoredPoint } from "../domain/company-point";

const { companyPoints, turnStops } = schema;

/**
 * `public.puntos` belongs to another app: it is only ever READ here, with raw SQL (it is not in this schema,
 * its migrations or the drizzle `schemaFilter`), and never written. The columns used are `id`, `nombre`,
 * `activo`, `codigo` and `es_interna`.
 */
const PUNTO_COLUMNS = sql`id, nombre, codigo, es_interna`;

const toPunto = (row: Record<string, unknown>): PublicPunto => ({
  id: String(row.id),
  nombre: typeof row.nombre === "string" ? row.nombre : "",
  codigo: typeof row.codigo === "string" ? row.codigo : null,
  esInterna: row.es_interna === true,
});

/** The active public puntos (internal ones included), by name. */
async function listActivePuntos(): Promise<PublicPunto[]> {
  const result = await db.execute(sql`select ${PUNTO_COLUMNS} from public.puntos where activo is true order by nombre`);
  return result.rows.map(toPunto);
}

/** Public puntos by id, active or not: a stop keeps showing the name of a punto that was switched off. */
export async function loadPuntosByIds(ids: readonly string[]): Promise<Map<string, PublicPunto>> {
  const valid = [...new Set(ids.filter(isUuid))];
  if (valid.length === 0) return new Map();
  const list = sql.join(
    valid.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
  const result = await db.execute(sql`select ${PUNTO_COLUMNS} from public.puntos where id in (${list})`);
  return new Map(result.rows.map(toPunto).map((p) => [p.id, p]));
}

const storedColumns = {
  id: companyPoints.id,
  puntoId: companyPoints.puntoId,
  code: companyPoints.code,
  name: companyPoints.name,
  address: companyPoints.address,
  mapsUrl: companyPoints.mapsUrl,
  latitude: companyPoints.latitude,
  longitude: companyPoints.longitude,
};

async function listStored(): Promise<StoredPoint[]> {
  return db.select(storedColumns).from(companyPoints).orderBy(asc(companyPoints.id));
}

/** Every active public punto with its stored info, plus the own points: what the pickers and the page list. */
export async function loadCompanyPointRows(): Promise<CompanyPointRow[]> {
  const [publics, stored] = await Promise.all([listActivePuntos(), listStored()]);
  return mergePoints(publics, stored);
}

/** Which of these `company_points` rows exist. */
export async function findExistingPointIds(ids: readonly number[]): Promise<number[]> {
  if (ids.length === 0) return [];
  const rows = await db.select({ id: companyPoints.id }).from(companyPoints).where(inArray(companyPoints.id, [...ids]));
  return rows.map((r) => r.id);
}

/** The code of a public punto as stored, or null when it is blank, invalid or already held by another row. */
async function copyableCode(codigo: string | null): Promise<string | null> {
  const code = codigo === null ? null : normalizePointCode(codigo);
  if (code === null) return null;
  const [holder] = await db.select({ id: companyPoints.id }).from(companyPoints).where(eq(companyPoints.code, code)).limit(1);
  return holder ? null : code;
}

/** The `company_points` id of an active public punto, creating its row the first time; null when the punto is not active. */
export async function ensurePointForPunto(puntoId: string, createdBy: string): Promise<number | null> {
  if (!isUuid(puntoId)) return null;
  const [punto] = (await db.execute(sql`select ${PUNTO_COLUMNS} from public.puntos where id = ${puntoId}::uuid and activo is true`)).rows.map(toPunto);
  if (!punto) return null;
  const [existing] = await db.select({ id: companyPoints.id }).from(companyPoints).where(eq(companyPoints.puntoId, puntoId));
  if (existing) return existing.id;
  const [created] = await db
    .insert(companyPoints)
    .values({ puntoId, code: await copyableCode(punto.codigo), createdBy })
    .onConflictDoNothing({ target: companyPoints.puntoId })
    .returning({ id: companyPoints.id });
  if (created) return created.id;
  // Somebody else created it a moment ago.
  const [raced] = await db.select({ id: companyPoints.id }).from(companyPoints).where(eq(companyPoints.puntoId, puntoId));
  return raced?.id ?? null;
}

/** The commands' port, backed by the database. */
export const companyPointRepository: CompanyPointPorts = {
  listPublicPuntos: listActivePuntos,
  listStoredPoints: listStored,

  async findPoint(id) {
    const [row] = await db.select(storedColumns).from(companyPoints).where(eq(companyPoints.id, id));
    return row ?? null;
  },

  async findPointIdByCode(code, exceptId) {
    const rows = await db.select({ id: companyPoints.id }).from(companyPoints).where(eq(companyPoints.code, code));
    return rows.find((r) => r.id !== exceptId)?.id ?? null;
  },

  async insertOwnPoint(values) {
    await db.insert(companyPoints).values(values);
  },

  async saveLinkedInfo(puntoId, code, info, createdBy) {
    await db
      .insert(companyPoints)
      .values({ puntoId, code, ...info, createdBy })
      .onConflictDoUpdate({ target: companyPoints.puntoId, set: { ...info, updatedAt: new Date() } });
  },

  async updatePoint(id, values) {
    const updated = await db.update(companyPoints).set({ ...values, updatedAt: new Date() }).where(eq(companyPoints.id, id)).returning({ id: companyPoints.id });
    return updated.length > 0;
  },

  async countTurnsUsing(id) {
    // Every stop counts, cancelled ones too: the foreign key keeps the point while any row points at it.
    const [row] = await db.select({ total: countDistinct(turnStops.turnId) }).from(turnStops).where(eq(turnStops.companyPointId, id));
    return row?.total ?? 0;
  },

  async deletePoint(id) {
    const deleted = await db.delete(companyPoints).where(eq(companyPoints.id, id)).returning({ id: companyPoints.id });
    return deleted.length > 0;
  },

  expandMapsLink,
};
