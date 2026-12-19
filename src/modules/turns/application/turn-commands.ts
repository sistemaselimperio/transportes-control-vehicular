/**
 * Commands of the enturnamientos. Rules live in the domain; this layer re-checks permission and window
 * against the stored jornada on every call (the UI hides controls, it never decides) and talks to the ports.
 * A turn is a request: one vehicle with N ordered stops (each with its remission, place and weight) and a
 * needed hour; an admin assigns the vehicle later and marks the trip steps. A stop names its place with a
 * typed address, a finca of the clients catalog or a company point.
 */
import { ForbiddenError } from "@/lib/permissions";
import { isGoogleMapsLink } from "@/modules/clients/domain/maps-link";
import { todayInBogota, type IsoDate } from "@/modules/shared/domain/dates";
import { assessVehicle, blockMessage } from "../domain/assignment-suggestions";
import { isUuid } from "../domain/company-point";
import { estimateDurationMinutes, type TripRecord } from "../domain/duration-estimate";
import { hoursOf, windowsFromHours } from "../domain/jornada-hours";
import { kgToTons, MAX_WEIGHT_KG, normalizeRemissionNumber } from "../domain/remission";
import { bookingDateProblem, earlyWindowRunsToday, isFreeBookingDate, isSunday, nextWorkingDay } from "../domain/turn-calendar";
import { isTurnFilePath } from "../domain/turn-files";
import {
  assertVehicleAssignable,
  canCancelTurn,
  canDeleteTurn,
  canEditTurn,
  canManageTurns,
  canViewTurnFile,
  closeDayWindowNow,
  closeEarlyWindowNow,
  creationOrigin,
  earlyWindowOf,
  jornadaStatus,
  TurnError,
  validateWindow,
  type JornadaWindows,
  type TurnActor,
  type WindowOrigin,
} from "../domain/turn-rules";
import { applyTurnEvent, type TurnEvent, type TurnState, type TurnStatus, type TurnTransition } from "../domain/turn-status";
import { fincaWithoutMapsMessage, MAX_STOPS, renumberStops, type StopStatus } from "../domain/turn-stops";
import { bogotaInstant, isTimeOfDay } from "../domain/turn-window";

export interface TurnDayRecord extends JornadaWindows {
  id: number;
  date: IsoDate;
}

/** A stop of a request as stored. */
export interface TurnStopRecord {
  id: number;
  position: number;
  status: StopStatus;
  remissionNumber: string | null;
  /** The typed or read address; null when the stop is linked to a finca. */
  destination: string | null;
  mapsUrl: string | null;
  /** Tons; null only on stops copied from old requests. */
  weightTons: number | null;
  filePath: string | null;
  clientLocationId: number | null;
  /** The company point (`company_points.id`) the stop is linked to. */
  companyPointId: number | null;
  cancelledAt: Date | null;
  cancelledBy: string | null;
}

/** A request that was not cancelled, with the name of who made it. */
export interface TurnRecord {
  id: number;
  turnDayId: number;
  status: TurnStatus;
  vehicleId: number | null;
  /** Old requests only. */
  product: string | null;
  /** The remission number of the first active stop. */
  remissionNumber: string | null;
  /** The place of the first active stop ("Lugar"). */
  destination: string;
  /** The total of the active stops, in tons. */
  weightTons: number | null;
  /** Every stop, active ones first. */
  stops: TurnStopRecord[];
  /** Null when the request has no hour. */
  neededAt: Date | null;
  estimatedDurationMinutes: number | null;
  departedAt: Date | null;
  arrivedAt: Date | null;
  notFulfilledReason: string | null;
  /** Optional free-text note ("Observación"). */
  notes: string | null;
  createdBy: string | null;
  createdByName: string | null;
  /** The creator must link every stop to a finca of the clients catalog. */
  creatorRequiresClientLocation: boolean;
  /** The creator must link every stop to a company point. */
  creatorRequiresCompanyPoint: boolean;
}

/** The values of a stop once cleaned and checked. */
export interface StopValues {
  remissionNumber: string | null;
  destination: string | null;
  mapsUrl: string | null;
  weightTons: number;
  filePath: string | null;
  clientLocationId: number | null;
  companyPointId: number | null;
}

export interface NewStop extends StopValues {
  position: number;
}

export interface NewTurn {
  turnDayId: number;
  neededAt: Date | null;
  notes: string | null;
  createdBy: string;
  /** The window the request is made in. */
  origin: WindowOrigin;
  stops: NewStop[];
}

/** The request-level fields an edit changes. */
export interface TurnFields {
  neededAt: Date | null;
  notes: string | null;
  /** Present only when the edit moves the request to another jornada. */
  turnDayId?: number;
}

/** One stop as an edit leaves it: new when `id` is null. Cancelled stops keep their values. */
export interface StopWrite extends Omit<StopValues, "weightTons"> {
  id: number | null;
  position: number;
  status: StopStatus;
  weightTons: number | null;
  cancelledAt: Date | null;
  cancelledBy: string | null;
}

/** What a saved edit writes in one go: the fields (null: unchanged), every stop, and the cancellation when no stop is left. */
export interface TurnEdit {
  fields: TurnFields | null;
  stops: StopWrite[];
  cancellation: TurnPatch | null;
}

/** What a transition writes: the new state, plus the estimate or the cancellation when the event carries one. */
export interface TurnPatch extends TurnTransition {
  /** Undefined leaves it as it is; null clears it. */
  estimatedDurationMinutes?: number | null;
  cancelledAt?: Date;
  cancelledBy?: string;
}

/**
 * What a write that puts tons on a vehicle must still hold inside its own transaction: the request being
 * written (`exceptTurnId`) is a trip the vehicle can take: it fits in its capacity (each trip is checked on its
 * own; the number of trips and the day load never block). Checked against the stored data, so a concurrent
 * change of the vehicle cannot slip past it.
 */
export interface CapacityGuard {
  vehicleId: number;
  turnDayId: number;
  exceptTurnId: number;
  /** The total tons of the request once written. */
  requestTons: number;
}

export interface TurnPorts {
  findDayByDate(date: IsoDate): Promise<TurnDayRecord | null>;
  findDay(id: number): Promise<TurnDayRecord | null>;
  /** The jornada with the latest date, if any: a new one copies its hours. */
  findLatestDay(): Promise<TurnDayRecord | null>;
  /** Creates the jornada unless its date already has one (on conflict do nothing); null when it already existed. */
  insertDayIfAbsent(input: { date: IsoDate; createdBy: string | null } & JornadaWindows): Promise<TurnDayRecord | null>;
  /** Writes the windows of several jornadas in ONE transaction: a row with an id is updated, one without is created. */
  saveDays(rows: ReadonlyArray<{ id: number | null; date: IsoDate; windows: JornadaWindows }>, createdBy: string): Promise<void>;
  findVehicle(id: number): Promise<{ id: number; plate: string; status: string; capacity: number | null } | null>;
  /** Those of these fincas of the clients catalog that still exist, with their name and whether they have a Google Maps link. */
  findLocations(ids: readonly number[]): Promise<Array<{ id: number; name: string; hasMapsUrl: boolean }>>;
  /** Which of these company points (rows of `company_points`) still exist. */
  findExistingPointIds(ids: readonly number[]): Promise<number[]>;
  /**
   * The `company_points` id of an active public punto, creating its row the first time; null when the punto
   * does not exist or is not active any more.
   */
  ensurePointForPunto(puntoId: string, createdBy: string): Promise<number | null>;
  /** The requests of the jornada that were not cancelled. */
  listActiveTurns(turnDayId: number): Promise<TurnRecord[]>;
  /** A request that was not cancelled; null when it does not exist or was cancelled. */
  findTurn(id: number): Promise<TurnRecord | null>;
  /** The stored remission file of a stop of any request; null when the stop does not exist. */
  findStopFile(stopId: number): Promise<{ filePath: string | null; createdBy: string | null } | null>;
  /** The request that has an active stop with this remission number; null when it is free. */
  findLiveRemission(number: string): Promise<{ id: number } | null>;
  /** The most recent fulfilled trips, for the duration estimates. */
  listFulfilledTrips(): Promise<TripRecord[]>;
  /** Creates the request with its stops in one go. */
  insertTurn(input: NewTurn): Promise<void>;
  /** Writes the edit (including a move to another jornada, `fields.turnDayId`) only while the request still has the expected status; false when it changed meanwhile. With a guard, throws a TurnError when the vehicle would be overloaded. */
  saveEdit(id: number, expected: TurnStatus, edit: TurnEdit, guard?: CapacityGuard): Promise<boolean>;
  /** Writes the patch only while the request still has the expected status; false when it changed meanwhile. A cancellation also cancels its stops. With a guard, throws a TurnError when the vehicle would be overloaded. */
  saveTransition(id: number, expected: TurnStatus, patch: TurnPatch, guard?: CapacityGuard): Promise<boolean>;
  /** Removes the request for good. */
  deleteTurn(id: number): Promise<void>;
}

/** The request-level input: the needed hour and the note. */
export interface RequestInput {
  /** "HH:mm", Bogotá wall-clock on the date of the jornada; blank or null means no hour. */
  neededTime?: string | null;
  /** Optional note; blank or null means none. */
  notes?: string | null;
}

/** A stop as the user typed or confirmed it. */
export interface StopInput {
  /** Blank means none. */
  remissionNumber: string | null;
  /** The address; ignored when the stop is linked to a finca of the catalog. */
  destination: string | null;
  /** An optional Google Maps link. */
  mapsUrl?: string | null;
  /** Kilograms, as printed on the remission. */
  weightKg: number;
  filePath: string | null;
  /** The finca of the clients catalog; required when the creator requires it. */
  clientLocationId?: number | null;
  /** The company point (`company_points.id`); an own point, or a public one that already has its row. */
  companyPointId?: number | null;
  /** The uuid of an active public punto; its `company_points` row is created on demand. */
  puntoId?: string | null;
}

/**
 * A stop in an edit: `id` is null for a new one; `cancelled` cancels it. A saved stop whose `filePath` is
 * left out (undefined) keeps the file it has; null removes it and a path replaces it.
 */
export interface StopEdit extends Omit<StopInput, "filePath"> {
  id: number | null;
  cancelled?: boolean;
  filePath?: string | null;
}

const TEXT_MAX = 500;
const MAPS_URL_MAX = 2000;
const CHANGED = "La solicitud cambió mientras la editabas. Recarga la página.";
const CATALOG_REQUIRED = "Cada parada necesita un cliente y una finca del catálogo.";
const POINT_REQUIRED = "Cada parada necesita un punto de la empresa.";
const FILE_REQUIRED = "Cada parada necesita su remisión (PDF o foto).";
const POINT_GONE = "El punto ya no existe. Elige otro.";
const ONE_LINK = "Una parada solo puede tener una finca o un punto.";

/** What decides, for the creator of a request, how every stop names its place. */
interface PlaceRules {
  requireLocation: boolean;
  requirePoint: boolean;
}

/** The request fields cleaned and checked; the needed hour (optional) is read as Bogotá wall-clock on the jornada's date. */
function requestFields(input: RequestInput, day: TurnDayRecord): TurnFields {
  const neededTime = (input.neededTime ?? "").trim();
  if (neededTime !== "" && !isTimeOfDay(neededTime)) throw new TurnError("La hora no es válida.");
  const notes = (input.notes ?? "").trim();
  if (notes.length > TEXT_MAX) throw new TurnError("La observación es demasiado larga.");
  return { notes: notes === "" ? null : notes, neededAt: neededTime === "" ? null : bogotaInstant(day.date, neededTime) };
}

/** The stop's values, plus the public punto still to resolve into a company point once everything else checks out. */
interface CheckedStop {
  values: StopValues;
  puntoId: string | null;
}

/**
 * One stop's own fields cleaned and checked: the finca and the point must exist, a stop links at most one of
 * them, and a user that requires a point (or a finca) must pick it.
 */
function stopValues(input: StopInput, rules: PlaceRules, existingLocations: ReadonlyMap<number, { name: string; hasMapsUrl: boolean }>, existingPoints: ReadonlySet<number>): CheckedStop {
  const clientLocationId = input.clientLocationId ?? null;
  const companyPointId = input.companyPointId ?? null;
  const puntoId = companyPointId === null ? (input.puntoId ?? null) : null;
  const hasPoint = companyPointId !== null || puntoId !== null;
  if (hasPoint && clientLocationId !== null) throw new TurnError(ONE_LINK);
  if (rules.requirePoint) {
    if (!hasPoint) throw new TurnError(POINT_REQUIRED);
  } else if (clientLocationId === null && rules.requireLocation) {
    throw new TurnError(CATALOG_REQUIRED);
  }
  if (clientLocationId !== null) {
    const location = existingLocations.get(clientLocationId);
    if (!location) throw new TurnError("La finca ya no existe. Elige otra del catálogo.");
    // The driver finds the finca through its Maps link: a finca without one cannot receive a request.
    if (!location.hasMapsUrl) throw new TurnError(fincaWithoutMapsMessage(location.name));
  }
  if (companyPointId !== null && !existingPoints.has(companyPointId)) throw new TurnError(POINT_GONE);
  if (puntoId !== null && !isUuid(puntoId)) throw new TurnError(POINT_GONE);
  // A stop linked to a finca or a point keeps no address of its own: the catalog is the only source.
  let destination: string | null = null;
  if (clientLocationId === null && !hasPoint) {
    destination = (input.destination ?? "").trim();
    if (destination === "") throw new TurnError("El lugar es obligatorio.");
    if (destination.length > TEXT_MAX) throw new TurnError("El lugar es demasiado largo.");
  }
  if (!Number.isFinite(input.weightKg) || input.weightKg <= 0 || input.weightKg > MAX_WEIGHT_KG) {
    throw new TurnError("El peso no es válido: debe ser mayor que 0 y de hasta 100 toneladas.");
  }
  let remissionNumber: string | null = null;
  if (input.remissionNumber !== null && input.remissionNumber.trim() !== "") {
    remissionNumber = normalizeRemissionNumber(input.remissionNumber);
    if (remissionNumber === null) throw new TurnError("El número de la remisión no es válido.");
  }
  const link = (input.mapsUrl ?? "").trim();
  if (link !== "" && (link.length > MAPS_URL_MAX || !isGoogleMapsLink(link))) throw new TurnError("El enlace de Google Maps no es válido.");
  if (input.filePath !== null && !isTurnFilePath(input.filePath)) throw new TurnError("El archivo de la remisión no es válido.");
  return {
    values: { remissionNumber, destination, mapsUrl: link === "" ? null : link, weightTons: kgToTons(input.weightKg), filePath: input.filePath, clientLocationId, companyPointId },
    puntoId,
  };
}

/** The saved stop as an edit leaves it when nothing about it changes. */
const unchangedWrite = (s: TurnStopRecord): StopWrite => ({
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

export function createTurnCommands(ports: TurnPorts, clock: () => Date = () => new Date()) {
  function assertAdmin(actor: TurnActor): void {
    if (!canManageTurns(actor)) throw new ForbiddenError();
  }

  function assertUser(actor: TurnActor): void {
    if (!actor.canAdmin && !actor.canEnturn) throw new ForbiddenError();
  }

  /** Just the windows of a stored (or about to be created) jornada. */
  function windowsOf(d: JornadaWindows): JornadaWindows {
    return { opensAt: d.opensAt, closesAt: d.closesAt, dayWindowEnabled: d.dayWindowEnabled, earlyOpensAt: d.earlyOpensAt, earlyClosesAt: d.earlyClosesAt };
  }

  /** Both windows must open before they close (the same-day hours count even when it is switched off: the table checks them too). */
  function assertWindows(w: JornadaWindows): void {
    const early = earlyWindowOf(w);
    const problem = validateWindow(early.opensAt, early.closesAt) ?? validateWindow(w.opensAt, w.closesAt);
    if (problem) throw new TurnError(problem);
  }

  async function dayOrFail(id: number): Promise<TurnDayRecord> {
    const day = await ports.findDay(id);
    if (!day) throw new TurnError("Ese día ya no existe. Recarga la página.");
    return day;
  }

  /**
   * The jornada of `date`, created when it does not exist by copying the hours of the latest one (the defaults when
   * there is none); its early window falls on the previous working day. A lost insert race falls back to the winner's row.
   */
  async function ensureDay(date: IsoDate): Promise<TurnDayRecord> {
    const existing = await ports.findDayByDate(date);
    if (existing) return existing;
    const hours = hoursOf(await ports.findLatestDay());
    const created = await ports.insertDayIfAbsent({ date, ...windowsFromHours(date, hours), createdBy: null });
    if (created) return created;
    const winner = await ports.findDayByDate(date);
    if (!winner) throw new TurnError("No se pudo crear el horario de ese día.");
    return winner;
  }

  async function turnOrFail(id: number): Promise<TurnRecord> {
    const turn = await ports.findTurn(id);
    if (!turn) throw new TurnError("La solicitud ya no existe. Recarga la página.");
    return turn;
  }

  async function assignableVehicle(vehicleId: number): Promise<{ id: number; plate: string; status: string; capacity: number | null }> {
    const vehicle = await ports.findVehicle(vehicleId);
    if (!vehicle) throw new TurnError("El vehículo ya no existe.");
    assertVehicleAssignable(vehicle.status);
    return vehicle;
  }

  /** One remission per live stop: no other request may hold the number. */
  async function assertRemissionFree(number: string | null, exceptId: number | null): Promise<void> {
    if (number === null) return;
    const holder = await ports.findLiveRemission(number);
    if (holder && holder.id !== exceptId) throw new TurnError(`La remisión ${number} ya tiene una solicitud activa.`);
  }

  /**
   * The stops of a request cleaned and checked, in order: at least one and at most a route allows, each with a
   * finca of the catalog or a company point when the creator requires it, no remission number twice and none
   * held by another request. A public punto picked on a stop gets its `company_points` row only after all of
   * that holds; `actorId` is recorded as its creator.
   */
  async function checkedStops(inputs: readonly StopInput[], rules: PlaceRules, exceptTurnId: number | null, actorId: string): Promise<StopValues[]> {
    if (inputs.length === 0) throw new TurnError("Agrega al menos una parada.");
    if (inputs.length > MAX_STOPS) throw new TurnError(`Una solicitud admite hasta ${MAX_STOPS} paradas.`);
    const locationIds = [...new Set(inputs.flatMap((s) => s.clientLocationId ?? []))];
    const existingLocations = new Map((locationIds.length > 0 ? await ports.findLocations(locationIds) : []).map((l) => [l.id, l] as const));
    const pointIds = [...new Set(inputs.flatMap((s) => s.companyPointId ?? []))];
    const existingPoints = new Set(pointIds.length > 0 ? await ports.findExistingPointIds(pointIds) : []);
    const checked = inputs.map((input) => stopValues(input, rules, existingLocations, existingPoints));
    const numbers = checked.flatMap((c) => c.values.remissionNumber ?? []);
    const repeated = numbers.find((n, i) => numbers.indexOf(n) !== i);
    if (repeated) throw new TurnError(`La remisión ${repeated} está repetida en la solicitud.`);
    for (const number of numbers) await assertRemissionFree(number, exceptTurnId);
    const values: StopValues[] = [];
    for (const { values: stop, puntoId } of checked) {
      if (puntoId === null) {
        values.push(stop);
        continue;
      }
      const companyPointId = await ports.ensurePointForPunto(puntoId, actorId);
      if (companyPointId === null) throw new TurnError(POINT_GONE);
      values.push({ ...stop, companyPointId });
    }
    return values;
  }

  /**
   * Refuses when `requestTons` (the whole request) is heavier than the vehicle, whatever the other trips of the
   * jornada carry (they never block); returns the guard the write checks again.
   */
  async function capacityGuard(
    vehicle: { id: number; plate: string; capacity: number | null },
    turn: TurnRecord,
    requestTons: number,
  ): Promise<CapacityGuard> {
    const message = blockMessage(assessVehicle(vehicle, requestTons, await ports.listActiveTurns(turn.turnDayId), turn.id));
    if (message !== null) throw new TurnError(message);
    return { vehicleId: vehicle.id, turnDayId: turn.turnDayId, exceptTurnId: turn.id, requestTons };
  }

  /** Applies an event to the stored state and writes it, refusing when the request changed meanwhile. */
  async function transition(
    turn: TurnRecord,
    event: TurnEvent,
    extra: Omit<TurnPatch, keyof TurnTransition> = {},
    guard?: CapacityGuard,
  ): Promise<TurnTransition> {
    const state: TurnState = turn;
    const next = applyTurnEvent(state, event, clock());
    const saved = await ports.saveTransition(turn.id, turn.status, { ...next, ...extra }, guard);
    if (!saved) throw new TurnError("La solicitud cambió mientras la editabas. Recarga la página.");
    return next;
  }

  return {
    /**
     * Saves what is received TODAY (admin): the hours of the next working day's early window (when it falls on
     * today: not on a Sunday) and/or today's same-day window with its switch (not on a Sunday either). Rows that do
     * not exist are created from the hours of the latest jornada; the other windows of both rows are left as they
     * are. One transaction.
     */
    async saveReception(
      actor: TurnActor,
      input: {
        nextEarly: { opensTime: string; closesTime: string } | null;
        day: { enabled: boolean; opensTime: string; closesTime: string } | null;
      },
    ): Promise<void> {
      assertAdmin(actor);
      const today = todayInBogota(clock());
      if (input.day && isSunday(today)) throw new TurnError("Hoy es domingo: no se reciben pedidos para hoy.");
      if (input.nextEarly && !earlyWindowRunsToday(today)) throw new TurnError("Hoy no se puede cambiar el horario de pedidos del día siguiente.");
      if (!input.day && !input.nextEarly) throw new TurnError("Hoy no hay horario de pedidos para cambiar.");
      const nextDate = nextWorkingDay(today);
      const [todayDay, nextDay, latest] = await Promise.all([ports.findDayByDate(today), ports.findDayByDate(nextDate), ports.findLatestDay()]);
      const base = hoursOf(latest);
      const rows: Array<{ id: number | null; date: IsoDate; windows: JornadaWindows }> = [];
      const day = input.day;
      if (day) {
        const current = todayDay ?? { id: null, ...windowsFromHours(today, base) };
        rows.push({
          id: current.id,
          date: today,
          windows: { ...windowsOf(current), dayWindowEnabled: day.enabled, opensAt: bogotaInstant(today, day.opensTime), closesAt: bogotaInstant(today, day.closesTime) },
        });
      }
      const early = input.nextEarly;
      if (early) {
        const next = nextDay ?? { id: null, ...windowsFromHours(nextDate, base) };
        rows.push({
          id: next.id,
          date: nextDate,
          windows: { ...windowsOf(next), earlyOpensAt: bogotaInstant(today, early.opensTime), earlyClosesAt: bogotaInstant(today, early.closesTime) },
        });
      }
      for (const row of rows) assertWindows(row.windows);
      await ports.saveDays(rows, actor.userId);
    },

    /** Stops receiving requests now (admin): closes today's same-day window and the next jornada's early window (when it runs today), whichever are open. */
    async closeReceptionNow(actor: TurnActor): Promise<void> {
      assertAdmin(actor);
      const now = clock();
      const today = todayInBogota(now);
      const nextDate = nextWorkingDay(today);
      const [todayDay, nextDay] = await Promise.all([ports.findDayByDate(today), ports.findDayByDate(nextDate)]);
      const rows: Array<{ id: number | null; date: IsoDate; windows: JornadaWindows }> = [];
      const closedToday = todayDay ? closeDayWindowNow(todayDay, now) : null;
      if (todayDay && closedToday) rows.push({ id: todayDay.id, date: todayDay.date, windows: windowsOf(closedToday) });
      const closedNext = nextDay && earlyWindowRunsToday(today) ? closeEarlyWindowNow(nextDay, now) : null;
      if (nextDay && closedNext) rows.push({ id: nextDay.id, date: nextDay.date, windows: windowsOf(closedNext) });
      if (rows.length === 0) throw new TurnError("No hay un horario de pedidos abierto.");
      await ports.saveDays(rows, actor.userId);
    },

    /**
     * Makes sure the next working day (Sunday skipped) has its jornada, copying the hours of the latest one (the
     * defaults when there is none). Safe to call on every page load and from concurrent requests: an existing
     * jornada is reused and a lost insert race falls back to the winner's row.
     */
    async ensureNextDay(): Promise<TurnDayRecord> {
      return ensureDay(nextWorkingDay(todayInBogota(clock())));
    },

    /**
     * Creates a request (pendiente) for a date: its stops in order (remission, place, weight in kg each) and the
     * needed hour. The date is today up to 30 days ahead, never a Sunday. Today's and the next working day's
     * jornadas must exist and have an open window (an admin: always); a later date is booked freely and its jornada
     * is created on demand.
     */
    async enturn(actor: TurnActor, input: RequestInput & { date: IsoDate; stops: readonly StopInput[] }): Promise<void> {
      assertUser(actor);
      const now = clock();
      const today = todayInBogota(now);
      const problem = bookingDateProblem(input.date, today);
      if (problem !== null) throw new TurnError(problem);
      const day = isFreeBookingDate(input.date, today) ? await ensureDay(input.date) : await ports.findDayByDate(input.date);
      if (!day) throw new TurnError("Ese día no tiene horario de pedidos.");
      const origin = creationOrigin(actor, day, day.date, now);
      if (origin === null) {
        throw new TurnError(
          jornadaStatus(day, now) === "pending" ? "Todavía no se reciben pedidos." : "Ya no se reciben pedidos.",
        );
      }
      const fields = requestFields(input, day);
      if (input.stops.some((s) => s.filePath === null)) throw new TurnError(FILE_REQUIRED);
      const values = await checkedStops(input.stops, { requireLocation: actor.requiresClientLocation, requirePoint: actor.requiresCompanyPoint }, null, actor.userId);
      await ports.insertTurn({ turnDayId: day.id, ...fields, createdBy: actor.userId, origin, stops: values.map((v, i) => ({ position: i + 1, ...v })) });
    },

    /** Whether a live request other than `exceptTurnId` (the one being edited) holds the remission number: the review marks it before saving. */
    async isRemissionTaken(actor: TurnActor, raw: string, exceptTurnId: number | null = null): Promise<{ number: string | null; taken: boolean }> {
      assertUser(actor);
      const number = normalizeRemissionNumber(raw);
      if (number === null) return { number: null, taken: false };
      const holder = await ports.findLiveRemission(number);
      return { number, taken: holder !== null && holder.id !== exceptTurnId };
    },

    /**
     * Saves the whole request as the form leaves it: the hour, the note and every stop in the order given (new
     * ones have no id, `cancelled` ones are cancelled). An admin while it is not finished, an enturnadora her
     * own pendiente one while open. When no stop is left active the request is cancelled.
     *
     * Only an admin may change the date (`date` other than the current jornada's): it follows the rules of a new
     * request (today up to 30 days ahead, never a Sunday; a later date's jornada is created on demand, the admin
     * bypasses the reception windows) and the request keeps its vehicle. The needed hour is read on the new date.
     */
    async updateTurn(actor: TurnActor, turnId: number, input: RequestInput & { date?: IsoDate; stops: readonly StopEdit[] }): Promise<void> {
      const turn = await turnOrFail(turnId);
      const currentDay = await dayOrFail(turn.turnDayId);
      const now = clock();
      if (!canEditTurn(actor, turn, currentDay, now)) throw new ForbiddenError();
      let day = currentDay;
      if (input.date !== undefined && input.date !== currentDay.date) {
        if (!actor.canAdmin) throw new ForbiddenError();
        const today = todayInBogota(now);
        const problem = bookingDateProblem(input.date, today);
        if (problem !== null) throw new TurnError(problem);
        const target = isFreeBookingDate(input.date, today) ? await ensureDay(input.date) : await ports.findDayByDate(input.date);
        if (!target) throw new TurnError("Ese día no tiene horario de pedidos.");
        day = target;
      }
      const fields: TurnFields = { ...requestFields(input, day), ...(day.id === currentDay.id ? {} : { turnDayId: day.id }) };

      const saved = new Map(turn.stops.map((s) => [s.id, s]));
      const seen = new Set<number>();
      for (const edit of input.stops) {
        if (edit.id === null) continue;
        if (!saved.has(edit.id) || seen.has(edit.id)) throw new TurnError("Una parada ya no existe. Recarga la página.");
        seen.add(edit.id);
      }
      // The form lists every active stop: one missing means somebody changed the request meanwhile.
      if (turn.stops.some((s) => s.status === "activa" && !seen.has(s.id))) throw new TurnError(CHANGED);

      // The stops that stay active, in the order given; the others are cancelled (or were already).
      const live = input.stops.filter((e) => !e.cancelled && (e.id === null || saved.get(e.id)?.status === "activa"));
      let cancellation: TurnPatch | null = null;
      if (live.length === 0) {
        // The state machine speaks first: a request on the road cannot be cancelled whoever asks.
        const next = applyTurnEvent(turn, { type: "cancel" }, now);
        if (!canCancelTurn(actor, turn, day, now)) throw new ForbiddenError();
        cancellation = { ...next, cancelledAt: now, cancelledBy: actor.userId };
      }
      const kept = live.map((e) => ({ ...e, filePath: e.filePath === undefined ? (e.id === null ? null : (saved.get(e.id)?.filePath ?? null)) : e.filePath }));
      const rules = { requireLocation: turn.creatorRequiresClientLocation, requirePoint: turn.creatorRequiresCompanyPoint };
      // Every stop carries its remission: a new one needs a file and a saved one cannot lose it. Only a legacy
      // stop that never had a file may stay without one.
      for (const e of kept) {
        if (e.filePath === null && (e.id === null || saved.get(e.id)?.filePath != null)) throw new TurnError(FILE_REQUIRED);
      }
      const values = live.length === 0 ? [] : await checkedStops(kept, rules, turn.id, actor.userId);

      let next = 0;
      const writes: StopWrite[] = [];
      for (const edit of input.stops) {
        const record = edit.id === null ? undefined : saved.get(edit.id);
        if (record === undefined) {
          if (!edit.cancelled) writes.push({ id: null, position: 0, status: "activa", cancelledAt: null, cancelledBy: null, ...values[next++] });
        } else if (record.status !== "activa") {
          writes.push(unchangedWrite(record));
        } else if (edit.cancelled) {
          writes.push({ ...unchangedWrite(record), status: "cancelada", cancelledAt: now, cancelledBy: actor.userId });
        } else {
          writes.push({ id: record.id, position: 0, status: "activa", cancelledAt: null, cancelledBy: null, ...values[next++] });
        }
      }
      // Stops cancelled earlier that the form did not send stay as they are, after the rest.
      const listed = new Set(input.stops.flatMap((e) => e.id ?? []));
      const earlier = turn.stops.filter((s) => s.status !== "activa" && !listed.has(s.id)).sort((x, y) => x.position - y.position);
      writes.push(...earlier.map(unchangedWrite));

      // Raising the total of an assigned request must still fit in its vehicle (per trip); lowering or keeping it never blocks.
      let guard: CapacityGuard | undefined;
      if (turn.vehicleId !== null && live.length > 0) {
        const total = Math.round(writes.reduce((sum, w) => (w.status === "activa" ? sum + (w.weightTons ?? 0) : sum), 0) * 1000) / 1000;
        if (total > (turn.weightTons ?? 0)) {
          const vehicle = await ports.findVehicle(turn.vehicleId);
          if (vehicle) guard = await capacityGuard(vehicle, { ...turn, turnDayId: day.id }, total);
        }
      }

      if (!(await ports.saveEdit(turn.id, turn.status, { fields, stops: renumberStops(writes), cancellation }, guard))) throw new TurnError(CHANGED);
    },

    /** Cancels one stop (soft): who may edit the request may do it. The last active stop cancels the whole request. */
    async cancelStop(actor: TurnActor, turnId: number, stopId: number): Promise<void> {
      const turn = await turnOrFail(turnId);
      const day = await dayOrFail(turn.turnDayId);
      const now = clock();
      if (!canEditTurn(actor, turn, day, now)) throw new ForbiddenError();
      const target = turn.stops.find((s) => s.id === stopId && s.status === "activa");
      if (!target) throw new TurnError("La parada ya no existe o ya estaba cancelada. Recarga la página.");
      if (!turn.stops.some((s) => s.status === "activa" && s.id !== stopId)) {
        await transition(turn, { type: "cancel" }, { cancelledAt: now, cancelledBy: actor.userId });
        return;
      }
      const ordered = [...turn.stops].sort((x, y) => x.position - y.position);
      const writes = ordered.map((s) => (s.id === stopId ? { ...unchangedWrite(s), status: "cancelada" as const, cancelledAt: now, cancelledBy: actor.userId } : unchangedWrite(s)));
      if (!(await ports.saveEdit(turn.id, turn.status, { fields: null, stops: renumberStops(writes), cancellation: null }))) throw new TurnError(CHANGED);
    },

    /**
     * Assigns or changes the vehicle, or null to go back to pendiente (admin, any time). The expected duration
     * of the trip is saved with it (the one given, else the usual one for the address). The vehicle must have
     * a registered capacity of at least the tons of the whole request (each trip is checked on its own; the
     * number of trips and the day load of the vehicle never block).
     */
    async assign(actor: TurnActor, turnId: number, input: { vehicleId: number | null; durationMinutes?: number }): Promise<void> {
      assertAdmin(actor);
      const turn = await turnOrFail(turnId);
      const { vehicleId } = input;
      // The state machine speaks first: a request on the road cannot change vehicle whatever the vehicle is.
      applyTurnEvent(turn, { type: "assign", vehicleId }, clock());
      if (vehicleId === null) {
        await transition(turn, { type: "assign", vehicleId: null }, { estimatedDurationMinutes: null });
        return;
      }
      const vehicle = await assignableVehicle(vehicleId);
      const guard = await capacityGuard(vehicle, turn, turn.weightTons ?? 0);
      const durationMinutes = input.durationMinutes ?? estimateDurationMinutes(turn.destination, await ports.listFulfilledTrips());
      await transition(turn, { type: "assign", vehicleId }, { estimatedDurationMinutes: durationMinutes }, guard);
    },

    /** Salió: the vehicle left now (admin). */
    async depart(actor: TurnActor, turnId: number): Promise<void> {
      assertAdmin(actor);
      await transition(await turnOrFail(turnId), { type: "depart" });
    },

    /** Llegó: the trip is fulfilled now and the vehicle is free (admin). Without Salió, it left at the needed hour (none when it has no hour). */
    async arrive(actor: TurnActor, turnId: number): Promise<void> {
      assertAdmin(actor);
      await transition(await turnOrFail(turnId), { type: "arrive" });
    },

    /** Deshacer salida: an en_camino request goes back to asignado; the vehicle stays assigned (admin). */
    async undoDepart(actor: TurnActor, turnId: number): Promise<void> {
      assertAdmin(actor);
      await transition(await turnOrFail(turnId), { type: "undoDepart" });
    },

    /** Deshacer llegada: a cumplido request goes back to en_camino (asignado when it never had a departure); the vehicle stays assigned (admin). */
    async undoArrive(actor: TurnActor, turnId: number): Promise<void> {
      assertAdmin(actor);
      await transition(await turnOrFail(turnId), { type: "undoArrive" });
    },

    /** No cumplido: the trip did not happen, with a short reason; the vehicle is free (admin). */
    async markNotFulfilled(actor: TurnActor, turnId: number, reason: string): Promise<void> {
      assertAdmin(actor);
      await transition(await turnOrFail(turnId), { type: "notFulfilled", reason });
    },

    /** Cancels a request (soft): an admin a pendiente or asignado one, an enturnadora her own pendiente one while open. */
    async cancel(actor: TurnActor, turnId: number): Promise<void> {
      const turn = await turnOrFail(turnId);
      const day = await dayOrFail(turn.turnDayId);
      const now = clock();
      if (!canCancelTurn(actor, turn, day, now)) throw new ForbiddenError();
      await transition(turn, { type: "cancel" }, { cancelledAt: now, cancelledBy: actor.userId });
    },

    /** Deletes a request without leaving a record (admin). */
    async deleteTurn(actor: TurnActor, turnId: number): Promise<void> {
      if (!canDeleteTurn(actor)) throw new ForbiddenError();
      const turn = await turnOrFail(turnId);
      await ports.deleteTurn(turn.id);
    },

    /** The storage path of the remission file of a stop, only for an admin and its uploader; null when there is none. */
    async fileOf(actor: TurnActor, stopId: number): Promise<string | null> {
      assertUser(actor);
      const file = await ports.findStopFile(stopId);
      if (!file) return null;
      if (!canViewTurnFile(actor, file)) throw new ForbiddenError();
      return file.filePath;
    },
  };
}

export type TurnCommands = ReturnType<typeof createTurnCommands>;
