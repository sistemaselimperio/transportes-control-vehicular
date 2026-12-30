import { and, asc, between, eq, gte, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { IsoDate } from "@/modules/shared/domain/dates";
import { isInternalClass } from "@/modules/vehicles/domain/internal-classes";
import type { CapacityCheck, LoadSchedulePorts, ScheduleRecord, ScheduleVehicle } from "../application/load-schedule-commands";
import { assertSchedulable, type ScheduleStatus } from "../domain/load-schedule";

const { loadSchedules, vehicleClasses, vehicles } = schema;

const recordColumns = {
  id: loadSchedules.id,
  date: loadSchedules.date,
  vehicleId: loadSchedules.vehicleId,
  plate: loadSchedules.plate,
  proposedVehicleId: loadSchedules.proposedVehicleId,
  proposedPlate: loadSchedules.proposedPlate,
  supplier: loadSchedules.supplier,
  destinations: loadSchedules.destinations,
  weightTons: loadSchedules.weightTons,
  status: loadSchedules.status,
  version: loadSchedules.version,
};

/** The column is plain text guarded by a check constraint: it only ever holds a known status. */
const withStatus = <T extends { status: string }>(row: T) => ({ ...row, status: row.status as ScheduleStatus });

const vehicleColumns = { id: vehicles.id, plate: vehicles.plate, status: vehicles.status, capacity: vehicles.capacity };

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Locks the vehicle (its capacity and status cannot change until the write commits) and refuses when it does not fit. */
async function assertGuard(tx: Tx, guard: CapacityCheck | null): Promise<void> {
  if (!guard) return;
  const [vehicle] = await tx.select(vehicleColumns).from(vehicles).where(eq(vehicles.id, guard.vehicleId)).for("update");
  assertSchedulable(vehicle, guard.weightTons);
}

/** The row only while it is as the user saw it. */
const unchanged = (id: number, expected: { status: string; version: number }) =>
  and(eq(loadSchedules.id, id), eq(loadSchedules.status, expected.status), eq(loadSchedules.version, expected.version));

/** The commands' port, backed by the database. */
export const loadScheduleRepository: LoadSchedulePorts = {
  async find(id): Promise<ScheduleRecord | null> {
    const [row] = await db.select(recordColumns).from(loadSchedules).where(eq(loadSchedules.id, id));
    return row ? withStatus(row) : null;
  },

  async findVehicle(id): Promise<ScheduleVehicle | null> {
    const [row] = await db.select(vehicleColumns).from(vehicles).where(eq(vehicles.id, id));
    return row ?? null;
  },

  async insert(row, guard) {
    await db.transaction(async (tx) => {
      await assertGuard(tx, guard);
      await tx.insert(loadSchedules).values(row);
    });
  },

  async update(id, expected, changes, guard) {
    return db.transaction(async (tx) => {
      await assertGuard(tx, guard);
      const updated = await tx
        .update(loadSchedules)
        .set({ ...changes, version: sql`${loadSchedules.version} + 1`, updatedAt: new Date() })
        .where(unchanged(id, expected))
        .returning({ id: loadSchedules.id });
      return updated.length > 0;
    });
  },

  async remove(id, expected) {
    const removed = await db.delete(loadSchedules).where(unchanged(id, expected)).returning({ id: loadSchedules.id });
    return removed.length > 0;
  },
};

/** The trips from `from` to `to`, both included, with the current capacity of their vehicle. */
export async function loadScheduleRows(from: IsoDate, to: IsoDate) {
  const rows = await db
    .select({ ...recordColumns, capacity: vehicles.capacity, departedAt: loadSchedules.departedAt, arrivedAt: loadSchedules.arrivedAt })
    .from(loadSchedules)
    .leftJoin(vehicles, eq(vehicles.id, loadSchedules.vehicleId))
    .where(between(loadSchedules.date, from, to))
    .orderBy(asc(loadSchedules.date), asc(loadSchedules.createdAt), asc(loadSchedules.id));
  return rows.map(withStatus);
}

/** The active vehicles by plate, without the internal classes (trailers, motorcycles, machines), as in the other plate pickers. */
export async function loadScheduleVehicles() {
  const rows = await db
    .select({ id: vehicles.id, plate: vehicles.plate, capacity: vehicles.capacity, className: vehicleClasses.name })
    .from(vehicles)
    .innerJoin(vehicleClasses, eq(vehicleClasses.id, vehicles.classId))
    .where(eq(vehicles.status, "ACTIVE"))
    .orderBy(asc(vehicles.plate));
  return rows.filter((r) => !isInternalClass(r.className)).map(({ id, plate, capacity }) => ({ id, plate, capacity }));
}

/** How many trips wait for confirmation on each date from `from` on. */
export async function loadPendingByDate(from: IsoDate): Promise<Array<{ date: IsoDate; count: number }>> {
  return db
    .select({ date: loadSchedules.date, count: sql<number>`count(*)`.mapWith(Number) })
    .from(loadSchedules)
    .where(and(eq(loadSchedules.status, "por_confirmar"), gte(loadSchedules.date, from)))
    .groupBy(loadSchedules.date)
    .orderBy(asc(loadSchedules.date));
}

/** The confirmed and on-the-road trips of these dates. */
export async function loadCommittedTrips(dates: readonly IsoDate[]) {
  if (dates.length === 0) return [];
  return db
    .select({ date: loadSchedules.date, vehicleId: loadSchedules.vehicleId, supplier: loadSchedules.supplier, weightTons: loadSchedules.weightTons })
    .from(loadSchedules)
    .where(and(inArray(loadSchedules.date, [...dates]), inArray(loadSchedules.status, ["confirmado", "en_camino"])))
    .orderBy(asc(loadSchedules.createdAt), asc(loadSchedules.id));
}
