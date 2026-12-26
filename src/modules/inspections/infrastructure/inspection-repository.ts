import { and, desc, eq, gte, ilike, isNull, like, lte, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, schema } from "@/db";
import type { ClosureInput, ExitDecision, ExitDecisionInput } from "../domain/exit-decision";
import { escapeLikePattern, INSPECTIONS_PAGE_SIZE, type InspectionFilters } from "../domain/inspection-filters";
import { checklistItemIdsMatching } from "../domain/inspection-search";
import { applySelectedDriver, resolveInspectionLinks, type InspectionLinks } from "../domain/inspection-links";
import { DAILY_REPORT_STARTS_AT, latestPerPlate, type DailyReportRow } from "../domain/daily-report";
import { HIGH_PRIORITY_ITEM_IDS, highPriorityFailures, type HighPrioritySection } from "../domain/high-priority";
import { storedNotApplicable, uncheckedCount, type InspectionAnswers, type ValidInspection } from "../domain/preoperational-inspection";

const t = schema.preoperationalInspections;
const vehicle = schema.vehicles;
const driver = schema.drivers;

/** What the list shows: no answers and no signature, which are the heavy columns. */
export type InspectionListRow = {
  id: string;
  inspectionDate: string;
  inspectionTime: string;
  plate: string;
  driverName: string;
  route: string;
  hasCriticalFailure: boolean;
  /** Soft links: null when the typed plate / national id matched no registered record. */
  vehicleId: number | null;
  /** The registered spelling of the linked vehicle's plate (the one `/flota/[placa]` uses). */
  vehiclePlate: string | null;
  driverId: number | null;
  /** Applicable checklist items nobody answered (only critical ones are required). */
  uncheckedCount: number;
  /** Titles of the high-priority sections with a MAL, in form order; empty when none. */
  highPrioritySections: HighPrioritySection[];
  /** The maintenance chief's decision; null while pending. */
  exitDecision: ExitDecision | null;
};

/** Who decided / closed, and when; the names come from the user table (null if that user was deleted). */
export type InspectionExit = {
  authorizedTime: string | null;
  decidedAt: Date | null;
  decidedByName: string | null;
};

export type InspectionClosure = {
  date: string;
  workOrder: string;
  action: string;
  responsible: string;
  recordedAt: Date | null;
  recordedByName: string | null;
};

export type InspectionDetail = Omit<InspectionListRow, "uncheckedCount" | "highPrioritySections"> & {
  createdAt: Date;
  /** "Parte diario" fields; null on inspections saved before that tab existed. */
  restHours: string | null;
  location: string | null;
  fuel: string | null;
  pendingMaintenance: string | null;
  trailerPlate: string | null;
  driverNationalId: string;
  odometer: string;
  /** Ids of the checklist sections marked "no aplica". */
  notApplicableSections: string[];
  answers: InspectionAnswers;
  signature: string;
  trailerVehicleId: number | null;
  trailerRegisteredPlate: string | null;
  registeredDriverName: string | null;
  exit: InspectionExit | null;
  closure: InspectionClosure | null;
};

/** One row of a vehicle's own inspections; `asTrailer` tells it was pulled, not driven. */
export type VehicleInspectionRow = {
  id: string;
  inspectionDate: string;
  inspectionTime: string;
  driverName: string;
  hasCriticalFailure: boolean;
  /** Titles of the high-priority sections with a MAL, in form order; empty when none. */
  highPrioritySections: HighPrioritySection[];
  exitDecision: ExitDecision | null;
  asTrailer: boolean;
};

/**
 * Matches the typed header against the registered vehicles and drivers. A failed lookup only means
 * no links: the submission is saved either way.
 */
async function resolveLinks(
  value: ValidInspection,
): Promise<{ links: InspectionLinks; identity: DriverIdentity }> {
  const typed = { driverName: value.driverName, driverNationalId: value.driverNationalId };
  try {
    const [vehicles, drivers] = await Promise.all([
      db.select({ id: vehicle.id, plate: vehicle.plate }).from(vehicle),
      db.select({ id: driver.id, name: driver.name, nationalId: driver.nationalId }).from(driver),
    ]);
    const applied = applySelectedDriver(value, drivers);
    // The registered national id replaces the typed one, so the link uses it too.
    const identity = applied.ok ? applied : null;
    return {
      links: resolveInspectionLinks(
        { ...value, driverNationalId: identity?.driverNationalId ?? value.driverNationalId },
        vehicles,
        drivers,
      ),
      identity: identity ?? { ok: false },
    };
  } catch (e) {
    console.error("inspection link lookup failed", e);
    return {
      links: { vehicleId: null, trailerVehicleId: null, driverId: null },
      identity: typed.driverNationalId ? { ok: true, ...typed } : { ok: false },
    };
  }
}

type DriverIdentity = { ok: true; driverName: string; driverNationalId: string } | { ok: false };

/** Saves the inspection; `missingNationalId` when a picked driver has no registered id and none was typed. */
export async function insertInspection(value: ValidInspection): Promise<{ ok: true } | { ok: false; missingNationalId: true }> {
  const { links, identity } = await resolveLinks(value);
  if (!identity.ok) return { ok: false, missingNationalId: true };
  await db.insert(t).values({
    ...links,
    inspectionDate: value.date,
    inspectionTime: value.time,
    plate: value.plate,
    trailerPlate: value.trailerPlate,
    driverName: identity.driverName,
    driverNationalId: identity.driverNationalId,
    odometer: value.odometer,
    route: value.route,
    restHours: value.restHours,
    location: value.location,
    fuel: value.fuel,
    pendingMaintenance: value.pendingMaintenance,
    muleNotApplicable: value.notApplicableSections.includes("mule"),
    notApplicableSections: value.notApplicableSections,
    answers: value.answers,
    hasCriticalFailure: value.hasCriticalFailure,
    signature: value.signature,
  });
  return { ok: true };
}

/**
 * True when `answers` holds a MAL for any item of a high-priority section. Item ids are bound as
 * parameters, taken from the checklist so they cannot drift from the domain rule.
 */
function hasHighPriorityFailure(): SQL {
  const ids = sql.join(HIGH_PRIORITY_ITEM_IDS.map((id) => sql`${id}`), sql`, `);
  return sql`exists (select 1 from jsonb_each(${t.answers}) as a where a.value->>'status' = 'MAL' and a.key in (${ids}))`;
}

/** One page of inspections, newest first; `hasNext` tells whether another page follows. */
export async function listInspections(
  filters: InspectionFilters,
): Promise<{ rows: InspectionListRow[]; hasNext: boolean }> {
  const conditions: SQL[] = [];
  if (filters.plate) {
    conditions.push(like(sql`replace(${t.plate}, '-', '')`, `%${escapeLikePattern(filters.plate)}%`));
  }
  if (filters.from) conditions.push(gte(t.inspectionDate, filters.from));
  if (filters.to) conditions.push(lte(t.inspectionDate, filters.to));
  if (filters.driverId) conditions.push(eq(t.driverId, filters.driverId));
  if (filters.vehicleId) conditions.push(or(eq(t.vehicleId, filters.vehicleId), eq(t.trailerVehicleId, filters.vehicleId))!);
  if (filters.exit === "PENDING") conditions.push(isNull(t.exitDecision));
  else if (filters.exit !== "ALL") conditions.push(eq(t.exitDecision, filters.exit));
  if (filters.state === "HIGH_PRIORITY") conditions.push(hasHighPriorityFailure());
  else if (filters.state !== "ALL") conditions.push(eq(t.hasCriticalFailure, filters.state === "CRITICAL"));

  const rows = await db
    .select({
      id: t.id,
      inspectionDate: t.inspectionDate,
      inspectionTime: t.inspectionTime,
      plate: t.plate,
      driverName: t.driverName,
      route: t.route,
      hasCriticalFailure: t.hasCriticalFailure,
      vehicleId: t.vehicleId,
      vehiclePlate: vehicle.plate,
      driverId: t.driverId,
      exitDecision: t.exitDecision,
      // Needed only to count the unanswered items; not returned. The page is a handful of rows.
      answers: t.answers,
      notApplicableSections: t.notApplicableSections,
      muleNotApplicable: t.muleNotApplicable,
    })
    .from(t)
    .leftJoin(vehicle, eq(t.vehicleId, vehicle.id))
    .where(and(...conditions))
    .orderBy(desc(t.inspectionDate), desc(t.inspectionTime), desc(t.createdAt))
    .limit(INSPECTIONS_PAGE_SIZE + 1)
    .offset((filters.page - 1) * INSPECTIONS_PAGE_SIZE);

  return {
    rows: rows.slice(0, INSPECTIONS_PAGE_SIZE).map(({ answers, notApplicableSections, muleNotApplicable, ...row }) => ({
      ...row,
      uncheckedCount: uncheckedCount(answers, storedNotApplicable(notApplicableSections, muleNotApplicable)),
      highPrioritySections: highPriorityFailures(answers),
    })),
    hasNext: rows.length > INSPECTIONS_PAGE_SIZE,
  };
}

export async function findInspection(id: string): Promise<InspectionDetail | null> {
  const trailer = alias(schema.vehicles, "trailer");
  const decider = alias(schema.user, "decider");
  const recorder = alias(schema.user, "recorder");
  const [row] = await db
    .select({
      id: t.id,
      createdAt: t.createdAt,
      inspectionDate: t.inspectionDate,
      inspectionTime: t.inspectionTime,
      plate: t.plate,
      trailerPlate: t.trailerPlate,
      driverName: t.driverName,
      driverNationalId: t.driverNationalId,
      odometer: t.odometer,
      route: t.route,
      restHours: t.restHours,
      location: t.location,
      fuel: t.fuel,
      pendingMaintenance: t.pendingMaintenance,
      notApplicableSections: t.notApplicableSections,
      muleNotApplicable: t.muleNotApplicable,
      answers: t.answers,
      hasCriticalFailure: t.hasCriticalFailure,
      signature: t.signature,
      vehicleId: t.vehicleId,
      vehiclePlate: vehicle.plate,
      trailerVehicleId: t.trailerVehicleId,
      trailerRegisteredPlate: trailer.plate,
      driverId: t.driverId,
      registeredDriverName: driver.name,
      exitDecision: t.exitDecision,
      exitAuthorizedTime: t.exitAuthorizedTime,
      exitDecidedAt: t.exitDecidedAt,
      exitDecidedByName: decider.name,
      closureDate: t.closureDate,
      closureWorkOrder: t.closureWorkOrder,
      closureAction: t.closureAction,
      closureResponsible: t.closureResponsible,
      closureRecordedAt: t.closureRecordedAt,
      closureRecordedByName: recorder.name,
    })
    .from(t)
    .leftJoin(vehicle, eq(t.vehicleId, vehicle.id))
    .leftJoin(trailer, eq(t.trailerVehicleId, trailer.id))
    .leftJoin(driver, eq(t.driverId, driver.id))
    .leftJoin(decider, eq(t.exitDecidedBy, decider.id))
    .leftJoin(recorder, eq(t.closureRecordedBy, recorder.id))
    .where(eq(t.id, id))
    .limit(1);
  if (!row) return null;
  const {
    exitAuthorizedTime,
    exitDecidedAt,
    exitDecidedByName,
    closureDate,
    closureWorkOrder,
    closureAction,
    closureResponsible,
    closureRecordedAt,
    closureRecordedByName,
    notApplicableSections,
    muleNotApplicable,
    ...rest
  } = row;
  return {
    ...rest,
    notApplicableSections: storedNotApplicable(notApplicableSections, muleNotApplicable),
    exit: row.exitDecision
      ? { authorizedTime: exitAuthorizedTime, decidedAt: exitDecidedAt, decidedByName: exitDecidedByName }
      : null,
    closure: closureDate
      ? {
          date: closureDate,
          workOrder: closureWorkOrder ?? "",
          action: closureAction ?? "",
          responsible: closureResponsible ?? "",
          recordedAt: closureRecordedAt,
          recordedByName: closureRecordedByName,
        }
      : null,
  };
}

/** What the admin actions need to validate: the date and the answers. */
export async function findInspectionForDecision(
  id: string,
): Promise<{ inspectionDate: string; answers: InspectionAnswers; closed: boolean } | null> {
  const [row] = await db
    .select({ inspectionDate: t.inspectionDate, answers: t.answers, closureDate: t.closureDate })
    .from(t)
    .where(eq(t.id, id))
    .limit(1);
  if (!row) return null;
  const { closureDate, ...rest } = row;
  return { ...rest, closed: closureDate !== null };
}

/** Records (or overwrites) the exit decision; false when the inspection does not exist. */
export async function saveExitDecision(id: string, input: ExitDecisionInput, userId: string): Promise<boolean> {
  const updated = await db
    .update(t)
    .set({
      exitDecision: input.decision,
      exitAuthorizedTime: input.authorizedTime,
      exitDecidedAt: new Date(),
      exitDecidedBy: userId,
    })
    .where(eq(t.id, id))
    .returning({ id: t.id });
  return updated.length > 0;
}

/**
 * Records the novelty closure once: it is final, so a closure already on file is never overwritten
 * (the condition is in the UPDATE itself, so two concurrent saves cannot both win). False when the
 * inspection does not exist or is already closed.
 */
export async function saveClosure(id: string, input: ClosureInput, userId: string): Promise<boolean> {
  const updated = await db
    .update(t)
    .set({
      closureDate: input.date,
      closureWorkOrder: input.workOrder,
      closureAction: input.action,
      closureResponsible: input.responsible,
      closureRecordedAt: new Date(),
      closureRecordedBy: userId,
    })
    .where(and(eq(t.id, id), isNull(t.closureDate)))
    .returning({ id: t.id });
  return updated.length > 0;
}

/**
 * Text search of a vehicle's inspections: the driver's name, a failed (MAL) item whose label or
 * section matches ("frenos"), or the note typed on any item. ILIKE, so case-insensitive only
 * (the database has no unaccent).
 */
export function inspectionSearch(term: string, hiddenItemIds: readonly string[] = []): SQL | undefined {
  if (!term) return undefined;
  const pattern = `%${escapeLikePattern(term)}%`;
  const ids = checklistItemIdsMatching(term).filter((id) => !hiddenItemIds.includes(id));
  const failedItem = ids.length
    ? sql`exists (select 1 from jsonb_each(${t.answers}) as a where a.value->>'status' = 'MAL' and a.key in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)}))`
    : undefined;
  const shown = hiddenItemIds.length
    ? sql` and a.key not in (${sql.join(hiddenItemIds.map((id) => sql`${id}`), sql`, `)})`
    : sql``;
  const note = sql`exists (select 1 from jsonb_each(${t.answers}) as a where a.value->>'note' ilike ${pattern}${shown})`;
  return or(ilike(t.driverName, pattern), failedItem, note);
}

/** Text search of a vehicle's daily reports: the driver, the reported novelty (pending maintenance), the route and the location. */
function dailyReportSearch(term: string): SQL | undefined {
  if (!term) return undefined;
  const pattern = `%${escapeLikePattern(term)}%`;
  return or(ilike(t.driverName, pattern), ilike(t.pendingMaintenance, pattern), ilike(t.route, pattern), ilike(t.location, pattern));
}

/** The latest inspections of one vehicle, as tractor or as trailer, newest first; `search` narrows the whole history. */
export async function listVehicleInspections(vehicleId: number, limit: number, search = ""): Promise<VehicleInspectionRow[]> {
  const rows = await db
    .select({
      id: t.id,
      inspectionDate: t.inspectionDate,
      inspectionTime: t.inspectionTime,
      driverName: t.driverName,
      hasCriticalFailure: t.hasCriticalFailure,
      exitDecision: t.exitDecision,
      vehicleId: t.vehicleId,
      // Needed only to derive the high-priority sections; not returned.
      answers: t.answers,
    })
    .from(t)
    .where(and(or(eq(t.vehicleId, vehicleId), eq(t.trailerVehicleId, vehicleId)), inspectionSearch(search)))
    .orderBy(desc(t.inspectionDate), desc(t.inspectionTime), desc(t.createdAt))
    .limit(limit);
  return rows.map(({ vehicleId: tractorId, answers, ...row }) => ({
    ...row,
    highPrioritySections: highPriorityFailures(answers),
    asTrailer: tractorId !== vehicleId,
  }));
}

/** The latest daily reports of one vehicle (as tractor or as trailer), newest first, at most `limit`; `search` narrows the whole history. */
export async function listVehicleDailyReports(
  vehicleId: number,
  limit: number,
  search = "",
): Promise<(DailyReportRow & { createdAt: Date })[]> {
  return db
    .select({
      id: t.id,
      createdAt: t.createdAt,
      plate: t.plate,
      vehiclePlate: vehicle.plate,
      trailerPlate: t.trailerPlate,
      driverName: t.driverName,
      odometer: t.odometer,
      restHours: t.restHours,
      route: t.route,
      location: t.location,
      fuel: t.fuel,
      pendingMaintenance: t.pendingMaintenance,
    })
    .from(t)
    .leftJoin(vehicle, eq(t.vehicleId, vehicle.id))
    .where(
      and(
        or(eq(t.vehicleId, vehicleId), eq(t.trailerVehicleId, vehicleId)),
        gte(t.createdAt, DAILY_REPORT_STARTS_AT),
        dailyReportSearch(search),
      ),
    )
    .orderBy(desc(t.createdAt))
    .limit(limit);
}

/** One daily report by inspection id, with its Colombia date; null when missing or saved before the reports counted. */
export async function getDailyReport(id: string): Promise<(DailyReportRow & { createdAt: Date; inspectionDate: string }) | null> {
  const [row] = await db
    .select({
      id: t.id,
      createdAt: t.createdAt,
      inspectionDate: t.inspectionDate,
      plate: t.plate,
      vehiclePlate: vehicle.plate,
      trailerPlate: t.trailerPlate,
      driverName: t.driverName,
      odometer: t.odometer,
      restHours: t.restHours,
      route: t.route,
      location: t.location,
      fuel: t.fuel,
      pendingMaintenance: t.pendingMaintenance,
    })
    .from(t)
    .leftJoin(vehicle, eq(t.vehicleId, vehicle.id))
    .where(and(eq(t.id, id), gte(t.createdAt, DAILY_REPORT_STARTS_AT)))
    .limit(1);
  return row ?? null;
}

/** Deletes an inspection for good; false when it did not exist. */
export async function deleteInspection(id: string): Promise<boolean> {
  const deleted = await db.delete(t).where(eq(t.id, id)).returning({ id: t.id });
  return deleted.length > 0;
}

/** One row per plate with its latest inspection of `date` (Colombia calendar date), ordered by plate. */
export async function listDailyReports(date: string): Promise<DailyReportRow[]> {
  const rows = await db
    .select({
      id: t.id,
      createdAt: t.createdAt,
      plate: t.plate,
      vehiclePlate: vehicle.plate,
      trailerPlate: t.trailerPlate,
      driverName: t.driverName,
      odometer: t.odometer,
      restHours: t.restHours,
      route: t.route,
      location: t.location,
      fuel: t.fuel,
      pendingMaintenance: t.pendingMaintenance,
    })
    .from(t)
    .leftJoin(vehicle, eq(t.vehicleId, vehicle.id))
    .where(and(eq(t.inspectionDate, date), gte(t.createdAt, DAILY_REPORT_STARTS_AT)));
  return latestPerPlate(rows);
}
