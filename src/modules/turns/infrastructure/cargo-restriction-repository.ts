import { and, desc, eq, gte, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { todayInBogota, type IsoDate } from "@/modules/shared/domain/dates";
import type { RestrictionSyncPorts } from "../application/cargo-restriction-sync";
import type { StoredBulletin } from "../domain/cargo-restriction";
import { findPublication, readPublication } from "./ministry-site";

const { cargoBulletins, cargoBulletinSync } = schema;

/** After a reading that failed or was cut, how long until a visit tries again. */
const RETRY_AFTER_MS = 60 * 60 * 1000;

const isoDate = z.iso.date();
const time = z.string().regex(/^\d{2}:\d{2}$/);
/** Checked before writing and after reading: the columns are JSON that came from a web page. */
const contentSchema = z.object({
  days: z.array(z.object({ date: isoDate, applies: z.boolean(), starts: time.nullable(), ends: time.nullable(), text: z.string().max(5000) })).max(200),
  roads: z.array(z.string().max(500)).max(200),
  exemptRoads: z.array(z.string().max(500)).max(200),
  problems: z.array(z.object({ date: isoDate.nullable(), text: z.string().max(1000) })).max(400),
});

export const restrictionSyncPorts: RestrictionSyncPorts = {
  find: findPublication,
  read: (url) => readPublication({ url }),
  async claim(firstPublication) {
    const now = new Date();
    const { attemptedAt, succeededAt, lastPublication } = cargoBulletinSync;
    const [row] = await db
      .insert(cargoBulletinSync)
      .values({ id: 1, lastPublication: firstPublication, attemptedAt: now })
      .onConflictDoUpdate({
        target: cargoBulletinSync.id,
        set: { attemptedAt: now },
        setWhere: and(lt(attemptedAt, new Date(now.getTime() - RETRY_AFTER_MS)), or(isNull(succeededAt), lt(succeededAt, new Date(`${todayInBogota(now)}T00:00:00-05:00`)))),
      })
      .returning({ last: lastPublication });
    return row?.last ?? null;
  },
  current(today) {
    return db.select({ id: cargoBulletins.id, url: cargoBulletins.url }).from(cargoBulletins).where(gte(cargoBulletins.lastDate, today));
  },
  async save({ id, url, ...content }) {
    const { days, roads, exemptRoads, problems } = contentSchema.parse(content);
    const updatedAt = new Date();
    if (days.length === 0) {
      // Unreadable now: the days read before stay, only the problem is noted.
      await db.insert(cargoBulletins).values({ id, url, days, roads, exemptRoads, problems }).onConflictDoUpdate({ target: cargoBulletins.id, set: { problems, updatedAt } });
      return;
    }
    const values = { url, lastDate: days.reduce((max, d) => (d.date > max ? d.date : max), days[0].date), days, roads, exemptRoads, problems };
    await db.insert(cargoBulletins).values({ id, ...values }).onConflictDoUpdate({ target: cargoBulletins.id, set: { ...values, updatedAt } });
  },
  async finish({ lastPublication, ok }) {
    const succeeded = ok ? { succeededAt: new Date() } : {};
    await db
      .update(cargoBulletinSync)
      .set({ lastPublication: sql`greatest(${cargoBulletinSync.lastPublication}, ${lastPublication})`, ...succeeded })
      .where(eq(cargoBulletinSync.id, 1));
  },
};

/** The bulletins that talk about `from` or later, and the ones without any readable day. */
export async function loadBulletins(from: IsoDate): Promise<StoredBulletin[]> {
  const rows = await db
    .select()
    .from(cargoBulletins)
    .where(or(gte(cargoBulletins.lastDate, from), isNull(cargoBulletins.lastDate)))
    .orderBy(desc(cargoBulletins.id));
  return rows.map(({ id, url, createdAt, ...content }) => ({ id, url, foundOn: todayInBogota(createdAt), ...contentSchema.parse(content) }));
}

/** The Bogotá day of the last reading without failures. */
export async function loadLastReading(): Promise<IsoDate | null> {
  const [row] = await db.select({ at: cargoBulletinSync.succeededAt }).from(cargoBulletinSync).where(eq(cargoBulletinSync.id, 1));
  return row?.at ? todayInBogota(row.at) : null;
}
