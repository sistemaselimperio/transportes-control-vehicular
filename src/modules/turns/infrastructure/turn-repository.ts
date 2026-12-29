import { and, asc, between, desc, eq, inArray, isNotNull, ne, or, sql, type SQLWrapper } from "drizzle-orm";
import { db, schema } from "@/db";
import { isInternalClass } from "@/modules/vehicles/domain/internal-classes";
import type { IsoDate } from "@/modules/shared/domain/dates";
import type { TurnSearchPorts } from "../application/turn-search";
import type { CapacityGuard, StopWrite, TurnPatch, TurnPorts, TurnRecord, TurnStopRecord } from "../application/turn-commands";
import { assessVehicle, blockMessage, type LoadTurn } from "../domain/assignment-suggestions";
import type { TripRecord } from "../domain/duration-estimate";
import { pointLabel } from "../domain/company-point";
import { distinctAddresses } from "../domain/remission";
import type { TurnDayRow, TurnRow } from "../domain/turn-board";
import { TurnError } from "../domain/turn-error";
import { FOLD_FROM, FOLD_TO, REMISSION_SEPARATORS, searchPatterns, type TurnSearch } from "../domain/turn-search";
import type { WindowOrigin } from "../domain/turn-rules";
import type { TurnStatus } from "../domain/turn-status";
import { summarizeStops, type StopRow, type StopStatus } from "../domain/turn-stops";

import { ensurePointForPunto, findExistingPointIds, loadPuntosByIds } from "./company-point-repository";

const { turnDays, turns, turnStops, clientLocations, clients, companyPoints, vehicles, vehicleClasses, user } = schema;

/** Everything but the cancelled requests. */
const activeTurn = ne(turns.status, "cancelado");

/** Moves the stops of an edit out of the way of each other's positions (the unique index) before they are placed. */
const POSITION_PARK = 1000;

/** How many fulfilled trips are read for the duration estimates (the estimate uses 5 per address). */
const HISTORY_LIMIT = 600;
/** How many recent requests are read for the address suggestions. */
const ADDRESS_SCAN_LIMIT = 1500;

const dayColumns = {
  id: turnDays.id,
  date: turnDays.date,
  opensAt: turnDays.opensAt,
  closesAt: turnDays.closesAt,
  earlyOpensAt: turnDays.earlyOpensAt,
  earlyClosesAt: turnDays.earlyClosesAt,
  dayWindowEnabled: turnDays.dayWindowEnabled,
};

const turnRecordColumns = {
  id: turns.id,
  turnDayId: turns.turnDayId,
  status: turns.status,
  vehicleId: turns.vehicleId,
  origin: turns.origin,
  product: turns.product,
  legacyRemissionNumber: turns.remissionNumber,
  legacyDestination: turns.destination,
  legacyWeightTons: turns.weightTons,
  legacyFilePath: turns.filePath,
  neededAt: turns.neededAt,
  estimatedDurationMinutes: turns.estimatedDurationMinutes,
  departedAt: turns.departedAt,
  arrivedAt: turns.arrivedAt,
  notFulfilledReason: turns.notFulfilledReason,
  notes: turns.notes,
  createdBy: turns.createdBy,
  createdByName: user.name,
  creatorRequiresClientLocation: user.requiresClientLocation,
  creatorRequiresCompanyPoint: user.requiresCompanyPoint,
};

/** A stored stop with the finca (and client) or the company point it links to, when it does. */
type StoredStop = TurnStopRecord & { hasFile: boolean; location: StopRow["location"]; point: StopRow["point"] };

const toStopRecord = (s: StoredStop): TurnStopRecord => ({
  id: s.id,
  position: s.position,
  status: s.status,
  remissionNumber: s.remissionNumber,
  destination: s.destination,
  mapsUrl: s.mapsUrl,
  weightTons: s.weightTons,
  filePath: s.filePath,
  clientLocationId: s.clientLocationId,
  companyPointId: s.companyPointId,
  cancelledAt: s.cancelledAt,
  cancelledBy: s.cancelledBy,
});

const toStopRow = (s: StoredStop): StopRow => ({
  id: s.id,
  position: s.position,
  status: s.status,
  remissionNumber: s.remissionNumber,
  destination: s.destination,
  mapsUrl: s.mapsUrl,
  weightTons: s.weightTons,
  hasFile: s.hasFile,
  location: s.location,
  point: s.point,
});

/** The stops of the requests, each list by position, with their catalog link read from the catalog. */
async function loadStops(turnIds: readonly number[]): Promise<Map<number, StoredStop[]>> {
  const byTurn = new Map<number, StoredStop[]>();
  if (turnIds.length === 0) return byTurn;
  const rows = await db
    .select({
      id: turnStops.id,
      turnId: turnStops.turnId,
      position: turnStops.position,
      status: turnStops.status,
      remissionNumber: turnStops.remissionNumber,
      destination: turnStops.destination,
      mapsUrl: turnStops.mapsUrl,
      weightTons: turnStops.weightTons,
      filePath: turnStops.filePath,
      clientLocationId: turnStops.clientLocationId,
      companyPointId: turnStops.companyPointId,
      cancelledAt: turnStops.cancelledAt,
      cancelledBy: turnStops.cancelledBy,
      pointPuntoId: companyPoints.puntoId,
      pointCode: companyPoints.code,
      pointName: companyPoints.name,
      pointAddress: companyPoints.address,
      pointMapsUrl: companyPoints.mapsUrl,
      pointLatitude: companyPoints.latitude,
      pointLongitude: companyPoints.longitude,
      clientId: clients.id,
      clientName: clients.name,
      locationId: clientLocations.id,
      locationName: clientLocations.name,
      locationAddress: clientLocations.address,
      locationMapsUrl: clientLocations.mapsUrl,
      latitude: clientLocations.latitude,
      longitude: clientLocations.longitude,
    })
    .from(turnStops)
    .leftJoin(clientLocations, eq(clientLocations.id, turnStops.clientLocationId))
    .leftJoin(clients, eq(clients.id, clientLocations.clientId))
    .leftJoin(companyPoints, eq(companyPoints.id, turnStops.companyPointId))
    .where(inArray(turnStops.turnId, [...turnIds]))
    .orderBy(asc(turnStops.turnId), asc(turnStops.position));
  // The name of a public point lives in the other app's table: one read for all the stops of the page.
  const puntos = await loadPuntosByIds(rows.flatMap((r) => r.pointPuntoId ?? []));
  for (const row of rows) {
    const stop: StoredStop = {
      id: row.id,
      position: row.position,
      // The column is plain text guarded by a check constraint: it only ever holds a known status.
      status: row.status as StopStatus,
      remissionNumber: row.remissionNumber,
      destination: row.destination,
      mapsUrl: row.mapsUrl,
      weightTons: row.weightTons,
      filePath: row.filePath,
      clientLocationId: row.clientLocationId,
      companyPointId: row.companyPointId,
      cancelledAt: row.cancelledAt,
      cancelledBy: row.cancelledBy,
      hasFile: row.filePath !== null,
      point:
        row.companyPointId === null
          ? null
          : {
              pointId: row.companyPointId,
              label: pointLabel({ punto: row.pointPuntoId === null ? null : (puntos.get(row.pointPuntoId) ?? null), code: row.pointCode, name: row.pointName }),
              address: row.pointAddress,
              mapsUrl: row.pointMapsUrl,
              latitude: row.pointLatitude,
              longitude: row.pointLongitude,
            },
      location:
        row.locationId === null || row.clientId === null
          ? null
          : {
              clientId: row.clientId,
              clientName: row.clientName ?? "",
              locationId: row.locationId,
              locationName: row.locationName ?? "",
              address: row.locationAddress,
              mapsUrl: row.locationMapsUrl,
              latitude: row.latitude,
              longitude: row.longitude,
            },
    };
    const list = byTurn.get(row.turnId) ?? [];
    list.push(stop);
    byTurn.set(row.turnId, list);
  }
  return byTurn;
}

interface TurnRecordRow {
  id: number;
  turnDayId: number;
  status: string;
  vehicleId: number | null;
  product: string | null;
  legacyRemissionNumber: string | null;
  legacyDestination: string | null;
  legacyWeightTons: number | null;
  legacyFilePath: string | null;
  neededAt: Date | null;
  estimatedDurationMinutes: number | null;
  departedAt: Date | null;
  arrivedAt: Date | null;
  notFulfilledReason: string | null;
  notes: string | null;
  createdBy: string | null;
  createdByName: string | null;
  creatorRequiresClientLocation: boolean | null;
  creatorRequiresCompanyPoint: boolean | null;
}

/**
 * The flat fields of a request come from its stops. A request without stops (created by the previous
 * release between the migration and this one) falls back to its legacy columns for display.
 */
function flatFields(row: TurnRecordRow, stops: readonly StoredStop[]) {
  if (stops.length === 0) {
    return { destination: row.legacyDestination ?? "", remissionNumber: row.legacyRemissionNumber, weightTons: row.legacyWeightTons, hasFile: row.legacyFilePath !== null };
  }
  return summarizeStops(stops.map(toStopRow));
}

/** The column is plain text guarded by a check constraint: it only ever holds a known status. */
function toRecord(row: TurnRecordRow, stops: readonly StoredStop[]): TurnRecord {
  const { destination, remissionNumber, weightTons } = flatFields(row, stops);
  return {
    id: row.id,
    turnDayId: row.turnDayId,
    status: row.status as TurnStatus,
    vehicleId: row.vehicleId,
    product: row.product,
    remissionNumber,
    destination,
    weightTons,
    stops: stops.map(toStopRecord),
    neededAt: row.neededAt,
    estimatedDurationMinutes: row.estimatedDurationMinutes,
    departedAt: row.departedAt,
    arrivedAt: row.arrivedAt,
    notFulfilledReason: row.notFulfilledReason,
    notes: row.notes,
    createdBy: row.createdBy,
    createdByName: row.createdByName,
    creatorRequiresClientLocation: row.creatorRequiresClientLocation ?? false,
    creatorRequiresCompanyPoint: row.creatorRequiresCompanyPoint ?? false,
  };
}

/** The columns an edit writes for one stop. */
const stopColumns = (w: StopWrite) => ({
  position: w.position,
  status: w.status,
  remissionNumber: w.remissionNumber,
  destination: w.destination,
  mapsUrl: w.mapsUrl,
  weightTons: w.weightTons,
  filePath: w.filePath,
  clientLocationId: w.clientLocationId,
  companyPointId: w.companyPointId,
  cancelledAt: w.cancelledAt,
  cancelledBy: w.cancelledBy,
});

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Inside the write's transaction: locks the vehicle (concurrent writes to it wait their turn), reads what the
 * other requests of the jornada put on it right now and refuses when the request is heavier than the vehicle
 * (per trip: the number of trips and the day load never block).
 */
async function assertCapacity(tx: Tx, guard: CapacityGuard): Promise<void> {
  const [vehicle] = await tx
    .select({ id: vehicles.id, plate: vehicles.plate, capacity: vehicles.capacity })
    .from(vehicles)
    .where(eq(vehicles.id, guard.vehicleId))
    .for("update");
  if (!vehicle) throw new TurnError("El vehículo ya no existe.");
  const rows = await tx
    .select({
      id: turns.id,
      status: turns.status,
      legacyTons: turns.weightTons,
      stopCount: sql<number>`count(${turnStops.id})`.mapWith(Number),
      stopTons: sql<number>`coalesce(sum(${turnStops.weightTons}) filter (where ${turnStops.status} = 'activa'), 0)`.mapWith(Number),
    })
    .from(turns)
    .leftJoin(turnStops, eq(turnStops.turnId, turns.id))
    .where(and(eq(turns.turnDayId, guard.turnDayId), eq(turns.vehicleId, guard.vehicleId), ne(turns.id, guard.exceptTurnId), activeTurn))
    .groupBy(turns.id);
  // A request without stops (old ones) carries its legacy weight.
  const others: LoadTurn[] = rows.map((r) => ({
    id: r.id,
    vehicleId: vehicle.id,
    status: r.status as TurnStatus,
    weightTons: r.stopCount > 0 ? r.stopTons : r.legacyTons,
  }));
  const message = blockMessage(assessVehicle(vehicle, guard.requestTons, others, guard.exceptTurnId));
  if (message !== null) throw new TurnError(message);
}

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

  async findLatestDay() {
    const [row] = await db.select(dayColumns).from(turnDays).orderBy(desc(turnDays.date)).limit(1);
    return row ?? null;
  },

  async insertDayIfAbsent(input) {
    // The unique date makes a concurrent insert of the same day a no-op: the loser gets no row back.
    const [row] = await db.insert(turnDays).values(input).onConflictDoNothing({ target: turnDays.date }).returning(dayColumns);
    return row ?? null;
  },

  async saveDays(rows, createdBy) {
    await db.transaction(async (tx) => {
      for (const { id, date, windows } of rows) {
        if (id === null) {
          await tx.insert(turnDays).values({ date, ...windows, createdBy });
        } else {
          await tx
            .update(turnDays)
            .set({
              opensAt: windows.opensAt,
              closesAt: windows.closesAt,
              earlyOpensAt: windows.earlyOpensAt,
              earlyClosesAt: windows.earlyClosesAt,
              dayWindowEnabled: windows.dayWindowEnabled,
              updatedAt: new Date(),
            })
            .where(eq(turnDays.id, id));
        }
      }
    });
  },


  async findVehicle(id) {
    const [row] = await db
      .select({ id: vehicles.id, plate: vehicles.plate, status: vehicles.status, capacity: vehicles.capacity })
      .from(vehicles)
      .where(eq(vehicles.id, id));
    return row ?? null;
  },

  async findLocations(ids) {
    if (ids.length === 0) return [];
    const rows = await db
      .select({ id: clientLocations.id, name: clientLocations.name, mapsUrl: clientLocations.mapsUrl })
      .from(clientLocations)
      .where(inArray(clientLocations.id, [...ids]));
    return rows.map((r) => ({ id: r.id, name: r.name, hasMapsUrl: (r.mapsUrl ?? "").trim() !== "" }));
  },

  findExistingPointIds,
  ensurePointForPunto,

  async listActiveTurns(turnDayId): Promise<TurnRecord[]> {
    const rows = await db
      .select(turnRecordColumns)
      .from(turns)
      .leftJoin(user, eq(user.id, turns.createdBy))
      .where(and(eq(turns.turnDayId, turnDayId), activeTurn))
      .orderBy(asc(turns.neededAt), asc(turns.createdAt), asc(turns.id));
    const stops = await loadStops(rows.map((r) => r.id));
    return rows.map((row) => toRecord(row, stops.get(row.id) ?? []));
  },

  async findTurn(id) {
    const [row] = await db
      .select(turnRecordColumns)
      .from(turns)
      .leftJoin(user, eq(user.id, turns.createdBy))
      .where(and(eq(turns.id, id), activeTurn));
    if (!row) return null;
    return toRecord(row, (await loadStops([id])).get(id) ?? []);
  },

  async findStopFile(stopId) {
    const [row] = await db
      .select({ filePath: turnStops.filePath, createdBy: turns.createdBy })
      .from(turnStops)
      .innerJoin(turns, eq(turns.id, turnStops.turnId))
      .where(eq(turnStops.id, stopId));
    return row ?? null;
  },

  async findLiveRemission(number) {
    const [row] = await db
      .select({ id: turnStops.turnId })
      .from(turnStops)
      .where(and(eq(turnStops.remissionNumber, number), eq(turnStops.status, "activa")))
      .limit(1);
    return row ?? null;
  },

  async listFulfilledTrips(): Promise<TripRecord[]> {
    // The trip steps are on standby: only requests fulfilled before the stops (with the legacy place) feed the history.
    const rows = await db
      .select({ destination: turns.destination, status: turns.status, departedAt: turns.departedAt, arrivedAt: turns.arrivedAt })
      .from(turns)
      .where(and(eq(turns.status, "cumplido"), isNotNull(turns.destination), isNotNull(turns.departedAt), isNotNull(turns.arrivedAt)))
      .orderBy(desc(turns.arrivedAt))
      .limit(HISTORY_LIMIT);
    return rows.flatMap((r) => (r.destination === null ? [] : [{ ...r, destination: r.destination, status: r.status as TurnStatus }]));
  },

  async insertTurn(input) {
    await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(turns)
        .values({ turnDayId: input.turnDayId, neededAt: input.neededAt, notes: input.notes, createdBy: input.createdBy, origin: input.origin })
        .returning({ id: turns.id });
      await tx.insert(turnStops).values(input.stops.map((stop) => ({ turnId: created.id, ...stop })));
    });
  },

  async saveEdit(id, expected, edit, guard) {
    return db.transaction(async (tx) => {
      if (guard) await assertCapacity(tx, guard);
      const { cancellation } = edit;
      // Guards the whole edit: nothing is written when the request changed since it was read.
      const changes = cancellation
        ? {
            status: cancellation.status,
            vehicleId: cancellation.vehicleId,
            departedAt: cancellation.departedAt,
            arrivedAt: cancellation.arrivedAt,
            notFulfilledReason: cancellation.notFulfilledReason,
            cancelledAt: cancellation.cancelledAt,
            cancelledBy: cancellation.cancelledBy,
          }
        : {};
      const updated = await tx
        .update(turns)
        .set({ status: expected, ...edit.fields, ...changes })
        .where(and(eq(turns.id, id), activeTurn, eq(turns.status, expected)))
        .returning({ id: turns.id });
      if (updated.length === 0) return false;

      // Park the saved stops first so reordering never hits the unique position (or a swapped remission number).
      const savedIds = edit.stops.flatMap((w) => w.id ?? []);
      if (savedIds.length > 0) {
        await tx
          .update(turnStops)
          .set({ position: sql`${turnStops.position} + ${POSITION_PARK}`, remissionNumber: null })
          .where(and(eq(turnStops.turnId, id), inArray(turnStops.id, savedIds)));
      }
      for (const write of edit.stops) {
        if (write.id === null) await tx.insert(turnStops).values({ turnId: id, ...stopColumns(write) });
        else await tx.update(turnStops).set(stopColumns(write)).where(and(eq(turnStops.id, write.id), eq(turnStops.turnId, id)));
      }
      return true;
    });
  },

  async saveTransition(id, expected, patch: TurnPatch, guard) {
    return db.transaction(async (tx) => {
      if (guard) await assertCapacity(tx, guard);
      const updated = await tx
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
      if (updated.length === 0) return false;
      // Cancelling a request cancels every stop it still has active (their remission numbers are free again).
      if (patch.status === "cancelado") {
        await tx
          .update(turnStops)
          .set({ status: "cancelada", cancelledAt: patch.cancelledAt ?? new Date(), cancelledBy: patch.cancelledBy })
          .where(and(eq(turnStops.turnId, id), eq(turnStops.status, "activa")));
      }
      return true;
    });
  },

  async deleteTurn(id) {
    await db.delete(turns).where(eq(turns.id, id));
  },
};

/** Whether a stop (or an old request) still points at this stored file. */
export async function isFileReferenced(path: string): Promise<boolean> {
  const [stop] = await db.select({ id: turnStops.id }).from(turnStops).where(eq(turnStops.filePath, path)).limit(1);
  if (stop) return true;
  // Requests of the previous release kept the file on the request itself.
  const [legacy] = await db.select({ id: turns.id }).from(turns).where(eq(turns.filePath, path)).limit(1);
  return legacy !== undefined;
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
 * The requests of several jornadas that were not cancelled (all of them with `includeCancelled`, for the
 * search), with the plate (when assigned) and who made them, by needed hour, grouped by jornada id.
 */
export async function loadTurnRowsByDay(turnDayIds: readonly number[], options: { includeCancelled?: boolean } = {}): Promise<Map<number, TurnRow[]>> {
  const byDay = new Map<number, TurnRow[]>();
  if (turnDayIds.length === 0) return byDay;
  const rows = await db
    .select({
      ...turnRecordColumns,
      plate: vehicles.plate,
      createdAt: turns.createdAt,
    })
    .from(turns)
    .leftJoin(vehicles, eq(vehicles.id, turns.vehicleId))
    .leftJoin(user, eq(user.id, turns.createdBy))
    .where(and(inArray(turns.turnDayId, [...turnDayIds]), options.includeCancelled ? undefined : activeTurn))
    .orderBy(asc(turns.neededAt), asc(turns.createdAt), asc(turns.id));
  const stopsByTurn = await loadStops(rows.map((r) => r.id));
  for (const row of rows) {
    const stops = stopsByTurn.get(row.id) ?? [];
    const { destination, remissionNumber, weightTons, hasFile } = flatFields(row, stops);
    const list = byDay.get(row.turnDayId) ?? [];
    list.push({
      id: row.id,
      // The column is plain text guarded by a check constraint: it only ever holds a known status.
      status: row.status as TurnStatus,
      vehicleId: row.vehicleId,
      plate: row.plate,
      product: row.product,
      remissionNumber,
      destination,
      weightTons,
      stops: stops.map(toStopRow),
      creatorRequiresClientLocation: row.creatorRequiresClientLocation ?? false,
      creatorRequiresCompanyPoint: row.creatorRequiresCompanyPoint ?? false,
      neededAt: row.neededAt,
      departedAt: row.departedAt,
      arrivedAt: row.arrivedAt,
      estimatedDurationMinutes: row.estimatedDurationMinutes,
      notFulfilledReason: row.notFulfilledReason,
      notes: row.notes,
      hasFile,
      // The column is plain text guarded by a check constraint: it only ever holds a known origin.
      origin: row.origin as WindowOrigin,
      createdBy: row.createdBy,
      createdByName: row.createdByName,
      createdAt: row.createdAt,
    });
    byDay.set(row.turnDayId, list);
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
    .select({ destination: turnStops.destination })
    .from(turnStops)
    .where(isNotNull(turnStops.destination))
    .orderBy(desc(turnStops.createdAt))
    .limit(ADDRESS_SCAN_LIMIT);
  return distinctAddresses(rows.flatMap((r) => r.destination ?? []));
}

/** The latest jornada (by date), whose hours the next one copies. */
export async function loadLatestDay(): Promise<TurnDayRow | null> {
  return turnRepository.findLatestDay();
}

/** How many live requests of a jornada were made in the anticipada window. */
export async function countAnticipadas(turnDayId: number): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(turns)
    .where(and(eq(turns.turnDayId, turnDayId), eq(turns.origin, "anticipada"), activeTurn));
  return row?.count ?? 0;
}

/** A column as the search compares it: the SQL twin of `foldSearchText`. */
const folded = (value: SQLWrapper) => sql`lower(regexp_replace(translate(${value}, ${FOLD_FROM}, ${FOLD_TO}), ${"\\s+"}, ' ', 'g'))`;

/**
 * The requests with a stop (cancelled ones too) whose remission, client, finca, company point or typed address
 * holds the term, or whose legacy columns do when they have no stops. Every date and status; newest first.
 */
export async function searchTurnIds({ term, plate }: TurnSearch, limit: number): Promise<Array<{ id: number; turnDayId: number }>> {
  const patterns = searchPatterns(term);
  const text = (value: SQLWrapper) => sql`${folded(value)} like ${patterns.text}`;
  const remission = (value: SQLWrapper) =>
    patterns.number === null ? text(value) : sql`(${text(value)} or regexp_replace(${folded(value)}, ${REMISSION_SEPARATORS}, '', 'g') like ${patterns.number})`;
  // The same label as `pointLabel`: the other app names its puntos (read only), own points are "CODE — name".
  const pointName = sql`coalesce(punto.nombre, concat_ws(' — ', ${companyPoints.code}, ${companyPoints.name}))`;

  const inStops = sql`exists (
    select 1 from ${turnStops}
    left join ${clientLocations} on ${clientLocations.id} = ${turnStops.clientLocationId}
    left join ${clients} on ${clients.id} = ${clientLocations.clientId}
    left join ${companyPoints} on ${companyPoints.id} = ${turnStops.companyPointId}
    left join public.puntos as punto on punto.id = ${companyPoints.puntoId}
    where ${turnStops.turnId} = ${turns.id} and ${or(
      remission(turnStops.remissionNumber),
      text(turnStops.destination),
      text(clients.name),
      text(clientLocations.name),
      sql`(${turnStops.companyPointId} is not null and ${text(pointName)})`,
    )}
  )`;
  const inLegacy = and(
    sql`not exists (select 1 from ${turnStops} where ${turnStops.turnId} = ${turns.id})`,
    or(remission(turns.remissionNumber), text(turns.destination)),
  );

  return db
    .select({ id: turns.id, turnDayId: turns.turnDayId })
    .from(turns)
    .innerJoin(turnDays, eq(turnDays.id, turns.turnDayId))
    .leftJoin(vehicles, eq(vehicles.id, turns.vehicleId))
    .where(and(or(inStops, inLegacy), plate ? eq(vehicles.plate, plate) : undefined))
    .orderBy(desc(turnDays.date), desc(turns.createdAt), desc(turns.id))
    .limit(limit);
}

/** The jornadas of these ids. */
export async function loadDaysByIds(ids: readonly number[]): Promise<TurnDayRow[]> {
  if (ids.length === 0) return [];
  return db.select(dayColumns).from(turnDays).where(inArray(turnDays.id, [...ids]));
}

/** Every plate that some request has: the options of the plate filter while searching. */
export async function listPlatesWithTurns(): Promise<string[]> {
  const rows = await db.selectDistinct({ plate: vehicles.plate }).from(turns).innerJoin(vehicles, eq(vehicles.id, turns.vehicleId)).orderBy(asc(vehicles.plate));
  return rows.map((r) => r.plate);
}

/** The search's port, backed by the database. */
export const turnSearchRepository: TurnSearchPorts = { searchTurnIds, loadDaysByIds, loadTurnRowsByDay, listPlatesWithTurns };
