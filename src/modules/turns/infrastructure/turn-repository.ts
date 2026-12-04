import { and, asc, between, desc, eq, inArray, isNotNull, ne, notInArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { isInternalClass } from "@/modules/vehicles/domain/internal-classes";
import type { IsoDate } from "@/modules/shared/domain/dates";
import type { TurnPatch, TurnPorts, TurnRecord } from "../application/turn-commands";
import type { TripRecord } from "../domain/duration-estimate";
import { distinctAddresses } from "../domain/remission";
import type { TurnDayRow, TurnRow } from "../domain/turn-board";
import type { TurnStatus } from "../domain/turn-status";

const { turnDays, turns, vehicles, vehicleClasses, user } = schema;

/** Everything but the cancelled requests. */
const activeTurn = ne(turns.status, "cancelado");

/** The trips that will not happen: their remission number may be used again. */
const INACTIVE: TurnStatus[] = ["cancelado", "no_cumplido"];

/** How many fulfilled trips are read for the duration estimates (the estimate uses 5 per address). */
const HISTORY_LIMIT = 600;
/** How many recent requests are read for the address suggestions. */
const ADDRESS_SCAN_LIMIT = 1500;

const dayColumns = { id: turnDays.id, date: turnDays.date, opensAt: turnDays.opensAt, closesAt: turnDays.closesAt };

const turnRecordColumns = {
  id: turns.id,
  turnDayId: turns.turnDayId,
  status: turns.status,
  vehicleId: turns.vehicleId,
  product: turns.product,
  remissionNumber: turns.remissionNumber,
  destination: turns.destination,
  weightTons: turns.weightTons,
  filePath: turns.filePath,
  neededAt: turns.neededAt,
  estimatedDurationMinutes: turns.estimatedDurationMinutes,
  departedAt: turns.departedAt,
  arrivedAt: turns.arrivedAt,
  notFulfilledReason: turns.notFulfilledReason,
  notes: turns.notes,
  createdBy: turns.createdBy,
  createdByName: user.name,
};

type TurnRecordRow = Omit<TurnRecord, "status"> & { status: string };

/** The column is plain text guarded by a check constraint: it only ever holds a known status. */
const toRecord = (row: TurnRecordRow): TurnRecord => ({ ...row, status: row.status as TurnStatus });

/** The commands' port, backed by the database. */
export const turnRepository: TurnPorts = {
  async findDayByDate(date) {
    const [row] = await db.select(dayColumns).from(turnDays).where(eq(turnDays.date, date));
    return row ?? null;
  },

  async findDay(id) {
    const [row] = await db.select(dayColumns).from(turnDays).where(eq(turnDays.id, id));
    return row ?? null;
  },

  async insertDay(input) {
    const [row] = await db.insert(turnDays).values(input).returning(dayColumns);
    return row;
  },

  async updateDayWindow(id, opensAt, closesAt) {
    await db.update(turnDays).set({ opensAt, closesAt, updatedAt: new Date() }).where(eq(turnDays.id, id));
  },

  async findVehicle(id) {
    const [row] = await db
      .select({ id: vehicles.id, status: vehicles.status, capacity: vehicles.capacity })
      .from(vehicles)
      .where(eq(vehicles.id, id));
    return row ?? null;
  },

  async listActiveTurns(turnDayId): Promise<TurnRecord[]> {
    const rows = await db
      .select(turnRecordColumns)
      .from(turns)
      .leftJoin(user, eq(user.id, turns.createdBy))
      .where(and(eq(turns.turnDayId, turnDayId), activeTurn))
      .orderBy(asc(turns.neededAt), asc(turns.createdAt), asc(turns.id));
    return rows.map(toRecord);
  },

  async findTurn(id) {
    const [row] = await db
      .select(turnRecordColumns)
      .from(turns)
      .leftJoin(user, eq(user.id, turns.createdBy))
      .where(and(eq(turns.id, id), activeTurn));
    return row ? toRecord(row) : null;
  },

  async findTurnFile(id) {
    const [row] = await db.select({ filePath: turns.filePath, createdBy: turns.createdBy }).from(turns).where(eq(turns.id, id));
    return row ?? null;
  },

  async findLiveRemission(number) {
    const [row] = await db
      .select({ id: turns.id })
      .from(turns)
      .where(and(eq(turns.remissionNumber, number), notInArray(turns.status, INACTIVE)))
      .limit(1);
    return row ?? null;
  },

  async listFulfilledTrips(): Promise<TripRecord[]> {
    const rows = await db
      .select({ destination: turns.destination, status: turns.status, departedAt: turns.departedAt, arrivedAt: turns.arrivedAt })
      .from(turns)
      .where(and(eq(turns.status, "cumplido"), isNotNull(turns.departedAt), isNotNull(turns.arrivedAt)))
      .orderBy(desc(turns.arrivedAt))
      .limit(HISTORY_LIMIT);
    return rows.map((r) => ({ ...r, status: r.status as TurnStatus }));
  },

  async insertTurn(input) {
    await db.insert(turns).values(input);
  },

  async updateTurn(id, expected, fields) {
    const updated = await db
      .update(turns)
      .set(fields)
      .where(and(eq(turns.id, id), activeTurn, eq(turns.status, expected)))
      .returning({ id: turns.id });
    return updated.length > 0;
  },

  async saveTransition(id, expected, patch: TurnPatch) {
    const updated = await db
      .update(turns)
      .set({
        status: patch.status,
        vehicleId: patch.vehicleId,
        departedAt: patch.departedAt,
        arrivedAt: patch.arrivedAt,
        notFulfilledReason: patch.notFulfilledReason,
        // Undefined keys are left out by the query builder: the estimate and the cancellation only change when the event carries them.
        estimatedDurationMinutes: patch.estimatedDurationMinutes,
        cancelledAt: patch.cancelledAt,
        cancelledBy: patch.cancelledBy,
      })
      .where(and(eq(turns.id, id), eq(turns.status, expected)))
      .returning({ id: turns.id });
    return updated.length > 0;
  },

  async deleteTurn(id) {
    await db.delete(turns).where(eq(turns.id, id));
  },
};

/** Whether a request still points at this stored file. */
export async function isFileReferenced(path: string): Promise<boolean> {
  const [row] = await db.select({ id: turns.id }).from(turns).where(eq(turns.filePath, path)).limit(1);
  return row !== undefined;
}

/** The jornada of a date, if any. */
export async function loadDayByDate(date: IsoDate): Promise<TurnDayRow | null> {
  return turnRepository.findDayByDate(date);
}

/** The jornadas from `from` to `to`, both included, by date. */
export async function loadDaysBetween(from: IsoDate, to: IsoDate): Promise<TurnDayRow[]> {
  return db.select(dayColumns).from(turnDays).where(between(turnDays.date, from, to)).orderBy(asc(turnDays.date));
}

/**
 * The requests of several jornadas that were not cancelled, with the plate (when assigned) and who made
 * them, by needed hour, grouped by jornada id.
 */
export async function loadTurnRowsByDay(turnDayIds: readonly number[]): Promise<Map<number, TurnRow[]>> {
  const byDay = new Map<number, TurnRow[]>();
  if (turnDayIds.length === 0) return byDay;
  const rows = await db
    .select({
      turnDayId: turns.turnDayId,
      id: turns.id,
      status: turns.status,
      vehicleId: turns.vehicleId,
      plate: vehicles.plate,
      product: turns.product,
      remissionNumber: turns.remissionNumber,
      destination: turns.destination,
      weightTons: turns.weightTons,
      neededAt: turns.neededAt,
      departedAt: turns.departedAt,
      arrivedAt: turns.arrivedAt,
      estimatedDurationMinutes: turns.estimatedDurationMinutes,
      notFulfilledReason: turns.notFulfilledReason,
      notes: turns.notes,
      filePath: turns.filePath,
      createdBy: turns.createdBy,
      createdByName: user.name,
      createdAt: turns.createdAt,
    })
    .from(turns)
    .leftJoin(vehicles, eq(vehicles.id, turns.vehicleId))
    .leftJoin(user, eq(user.id, turns.createdBy))
    .where(and(inArray(turns.turnDayId, [...turnDayIds]), activeTurn))
    .orderBy(asc(turns.neededAt), asc(turns.createdAt), asc(turns.id));
  for (const { turnDayId, filePath, status, ...row } of rows) {
    const list = byDay.get(turnDayId) ?? [];
    list.push({ ...row, status: status as TurnStatus, hasFile: filePath !== null });
    byDay.set(turnDayId, list);
  }
  return byDay;
}

/** An active vehicle an admin can assign, with its capacity in tons (null when unknown). */
export interface AssignableVehicle {
  id: number;
  plate: string;
  capacity: number | null;
  status: string;
}

/** The active vehicles an admin can assign (the same vehicle may serve several requests of a jornada). */
export async function loadAssignableVehicles(): Promise<AssignableVehicle[]> {
  const rows = await db
    .select({ id: vehicles.id, plate: vehicles.plate, capacity: vehicles.capacity, status: vehicles.status, className: vehicleClasses.name })
    .from(vehicles)
    .innerJoin(vehicleClasses, eq(vehicleClasses.id, vehicles.classId))
    .where(eq(vehicles.status, "ACTIVE"))
    .orderBy(asc(vehicles.plate));
  return rows.filter((r) => !isInternalClass(r.className)).map((r) => ({ id: r.id, plate: r.plate, capacity: r.capacity, status: r.status }));
}

/** The addresses already used by requests, the most recent first and without repeats: the forms suggest them. */
export async function loadKnownAddresses(): Promise<string[]> {
  const rows = await db
    .select({ destination: turns.destination })
    .from(turns)
    .orderBy(desc(turns.createdAt))
    .limit(ADDRESS_SCAN_LIMIT);
  return distinctAddresses(rows.map((r) => r.destination));
}

/** The opening and closing instants of the latest jornada: the next one starts from the same hours. */
export async function loadLatestWindow(): Promise<{ opensAt: Date; closesAt: Date } | null> {
  const [row] = await db
    .select({ opensAt: turnDays.opensAt, closesAt: turnDays.closesAt })
    .from(turnDays)
    .orderBy(desc(turnDays.date))
    .limit(1);
  return row ?? null;
}
