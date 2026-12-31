import { and, asc, between, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { loadHolidays } from "@/modules/human-resources/infrastructure/novelty-repository";
import type { IsoDate } from "@/modules/shared/domain/dates";
import type { MulePorts, MuleRecord, MuleTx } from "../application/mule-allotment-commands";
import { isMuleClass, muleKey, type MuleGroup, type MuleStatus } from "../domain/mule-allotment";

const { muleAllotmentChanges, muleAllotments, muleDayNotes, user, vehicleClasses, vehicles } = schema;

const recordColumns = {
  id: muleAllotments.id,
  date: muleAllotments.date,
  vehicleId: muleAllotments.vehicleId,
  plate: muleAllotments.plate,
  group: muleAllotments.group,
  status: muleAllotments.status,
  comment: muleAllotments.comment,
  version: muleAllotments.version,
};

/** Both columns are plain text guarded by check constraints: they only ever hold known values. */
const typed = <T extends { group: string; status: string }>(row: T) => ({ ...row, group: row.group as MuleGroup, status: row.status as MuleStatus });

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const unchanged = (id: number, version: number) => and(eq(muleAllotments.id, id), eq(muleAllotments.version, version));

function muleTx(tx: Tx): MuleTx {
  const select = () => tx.select(recordColumns).from(muleAllotments);
  return {
    async lockVehicle(id) {
      const [vehicle] = await tx.select({ id: vehicles.id, plate: vehicles.plate, status: vehicles.status, classId: vehicles.classId }).from(vehicles).where(eq(vehicles.id, id)).for("update");
      if (!vehicle) return null;
      const [vehicleClass] = await tx.select({ name: vehicleClasses.name }).from(vehicleClasses).where(eq(vehicleClasses.id, vehicle.classId));
      return { id: vehicle.id, plate: vehicle.plate, status: vehicle.status, className: vehicleClass?.name ?? "" };
    },
    async find(id): Promise<MuleRecord | null> {
      const [row] = await select().where(eq(muleAllotments.id, id));
      return row ? typed(row) : null;
    },
    async ofVehicle(vehicleId, from, to) {
      return (await select().where(and(eq(muleAllotments.vehicleId, vehicleId), between(muleAllotments.date, from, to)))).map(typed);
    },
    async pendingOn(date) {
      return (await select().where(and(eq(muleAllotments.date, date), eq(muleAllotments.status, "pendiente"))).orderBy(asc(muleAllotments.id))).map(typed);
    },
    async insert(row) {
      const [inserted] = await tx.insert(muleAllotments).values({ ...row, updatedBy: row.createdBy }).returning({ id: muleAllotments.id });
      return inserted.id;
    },
    async update(id, version, changes) {
      const updated = await tx
        .update(muleAllotments)
        .set({ ...changes, version: sql`${muleAllotments.version} + 1`, updatedAt: new Date() })
        .where(unchanged(id, version))
        .returning({ id: muleAllotments.id });
      return updated.length > 0;
    },
    async remove(id, version) {
      const removed = await tx.delete(muleAllotments).where(unchanged(id, version)).returning({ id: muleAllotments.id });
      return removed.length > 0;
    },
    async log(entries) {
      if (entries.length > 0) await tx.insert(muleAllotmentChanges).values(entries);
    },
  };
}

/** The commands' port, backed by the database. */
export const muleAllotmentRepository: MulePorts = {
  transaction: (work) => db.transaction((tx) => work(muleTx(tx))),

  holidays: async () => (await loadHolidays()).map((h) => h.date),

  async saveNote(date, note, userId) {
    const values = { note, updatedBy: userId, updatedAt: new Date() };
    await db.insert(muleDayNotes).values({ date, ...values }).onConflictDoUpdate({ target: muleDayNotes.date, set: values });
  },

  async deleteNote(date) {
    await db.delete(muleDayNotes).where(eq(muleDayNotes.date, date));
  },
};

/** The allotted days from `from` to `to`, with the current status of their vehicle. */
export async function loadMuleEntries(from: IsoDate, to: IsoDate) {
  const rows = await db
    .select({ ...recordColumns, vehicleStatus: vehicles.status })
    .from(muleAllotments)
    .leftJoin(vehicles, eq(vehicles.id, muleAllotments.vehicleId))
    .where(between(muleAllotments.date, from, to));
  return rows.map(typed);
}

/** Every tractor unit by plate, whatever its status: past days can be corrected with any of them. */
export async function loadMules() {
  const rows = await db
    .select({ id: vehicles.id, plate: vehicles.plate, status: vehicles.status, className: vehicleClasses.name })
    .from(vehicles)
    .innerJoin(vehicleClasses, eq(vehicleClasses.id, vehicles.classId))
    .orderBy(asc(vehicles.plate));
  return rows.filter((r) => isMuleClass(r.className)).map(({ id, plate, status }) => ({ id, plate, status }));
}

export async function loadMuleNotes(from: IsoDate, to: IsoDate) {
  return db.select({ date: muleDayNotes.date, note: muleDayNotes.note }).from(muleDayNotes).where(between(muleDayNotes.date, from, to));
}

/** The change log of these days, oldest first, with the name of who made each change. */
export async function loadMuleChanges(from: IsoDate, to: IsoDate) {
  return db
    .select({ date: muleAllotmentChanges.date, vehicleId: muleAllotmentChanges.vehicleId, plate: muleAllotmentChanges.plate, by: user.name, at: muleAllotmentChanges.changedAt })
    .from(muleAllotmentChanges)
    .leftJoin(user, eq(user.id, muleAllotmentChanges.changedBy))
    .where(between(muleAllotmentChanges.date, from, to))
    .orderBy(asc(muleAllotmentChanges.changedAt), asc(muleAllotmentChanges.id));
}

/** The group of each allotted vehicle on these dates, by `muleKey`. */
export async function loadMuleGroupsOn(dates: readonly IsoDate[]): Promise<Record<string, MuleGroup>> {
  if (dates.length === 0) return {};
  const rows = await db
    .select({ date: muleAllotments.date, vehicleId: muleAllotments.vehicleId, group: muleAllotments.group })
    .from(muleAllotments)
    .where(inArray(muleAllotments.date, [...dates]));
  return Object.fromEntries(rows.flatMap((r) => (r.vehicleId === null ? [] : [[muleKey(r.date, r.vehicleId), r.group as MuleGroup]])));
}
