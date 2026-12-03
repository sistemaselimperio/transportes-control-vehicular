/**
 * Commands of the enturnamientos. Rules live in the domain; this layer re-checks permission and window
 * against the stored jornada on every call (the UI hides controls, it never decides) and talks to the ports.
 * A turn is a request (remission, address, weight, needed hour); an admin assigns the vehicle later and
 * marks the trip steps.
 */
import { ForbiddenError } from "@/lib/permissions";
import type { IsoDate } from "@/modules/shared/domain/dates";
import { assignmentWarnings, busyUntil } from "../domain/assignment-suggestions";
import { estimateDurationMinutes, type TripRecord } from "../domain/duration-estimate";
import { kgToTons, MAX_WEIGHT_KG, normalizeRemissionNumber } from "../domain/remission";
import { isTurnFilePath } from "../domain/turn-files";
import {
  assertVehicleAssignable,
  canCancelTurn,
  canCreateTurn,
  canDeleteTurn,
  canEditTurn,
  canManageTurns,
  canViewTurnFile,
  TurnError,
  validateWindow,
  windowStatus,
  type TurnActor,
  type TurnWindow,
} from "../domain/turn-rules";
import { applyTurnEvent, type TurnEvent, type TurnState, type TurnStatus, type TurnTransition } from "../domain/turn-status";
import { bogotaInstant, isTimeOfDay } from "../domain/turn-window";

export interface TurnDayRecord extends TurnWindow {
  id: number;
  date: IsoDate;
}

/** A request that was not cancelled, with the name of who made it. */
export interface TurnRecord {
  id: number;
  turnDayId: number;
  status: TurnStatus;
  vehicleId: number | null;
  /** Old requests only. */
  product: string | null;
  remissionNumber: string | null;
  /** The address ("Lugar"). */
  destination: string;
  weightTons: number | null;
  filePath: string | null;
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
}

export interface NewTurn {
  turnDayId: number;
  remissionNumber: string | null;
  destination: string;
  weightTons: number;
  filePath: string | null;
  neededAt: Date | null;
  notes: string | null;
  createdBy: string;
}

export interface TurnFields {
  remissionNumber: string | null;
  destination: string;
  weightTons: number;
  neededAt: Date | null;
  notes: string | null;
}

/** What a transition writes: the new state, plus the estimate or the cancellation when the event carries one. */
export interface TurnPatch extends TurnTransition {
  /** Undefined leaves it as it is; null clears it. */
  estimatedDurationMinutes?: number | null;
  cancelledAt?: Date;
  cancelledBy?: string;
}

export interface TurnPorts {
  findDayByDate(date: IsoDate): Promise<TurnDayRecord | null>;
  findDay(id: number): Promise<TurnDayRecord | null>;
  insertDay(input: { date: IsoDate; opensAt: Date; closesAt: Date; createdBy: string }): Promise<TurnDayRecord>;
  updateDayWindow(id: number, opensAt: Date, closesAt: Date): Promise<void>;
  findVehicle(id: number): Promise<{ id: number; status: string; capacity: number | null } | null>;
  /** The requests of the jornada that were not cancelled. */
  listActiveTurns(turnDayId: number): Promise<TurnRecord[]>;
  /** A request that was not cancelled; null when it does not exist or was cancelled. */
  findTurn(id: number): Promise<TurnRecord | null>;
  /** The stored remission file of a request of any status; null when the request does not exist. */
  findTurnFile(id: number): Promise<{ filePath: string | null; createdBy: string | null } | null>;
  /** The request that holds a remission number (any status but cancelado and no_cumplido); null when it is free. */
  findLiveRemission(number: string): Promise<{ id: number } | null>;
  /** The most recent fulfilled trips, for the duration estimates. */
  listFulfilledTrips(): Promise<TripRecord[]>;
  insertTurn(input: NewTurn): Promise<void>;
  /** Writes the fields only while the request still has the expected status; false when it changed meanwhile. */
  updateTurn(id: number, expected: TurnStatus, fields: TurnFields): Promise<boolean>;
  /** Writes the patch only while the request still has the expected status; false when it changed meanwhile. */
  saveTransition(id: number, expected: TurnStatus, patch: TurnPatch): Promise<boolean>;
  /** Removes the request for good. */
  deleteTurn(id: number): Promise<void>;
}

/** What assigning tells the admin: warnings that never block. */
export interface AssignResult {
  warnings: string[];
}

export interface WindowInput {
  opensAt: Date;
  closesAt: Date;
}

export interface RequestInput {
  destination: string;
  /** Kilograms, as printed on the remission. */
  weightKg: number;
  /** "HH:mm", Bogotá wall-clock on the date of the jornada; blank or null means no hour. */
  neededTime?: string | null;
  /** Blank means none. */
  remissionNumber: string | null;
  /** Optional note; blank or null means none. */
  notes?: string | null;
}

const TEXT_MAX = 500;

/** The request fields cleaned and checked; the needed hour (optional) is read as Bogotá wall-clock on the jornada's date. */
function requestFields(input: RequestInput, day: TurnDayRecord): TurnFields {
  const destination = input.destination.trim();
  if (destination === "") throw new TurnError("El lugar es obligatorio.");
  if (destination.length > TEXT_MAX) throw new TurnError("El lugar es demasiado largo.");
  const neededTime = (input.neededTime ?? "").trim();
  if (neededTime !== "" && !isTimeOfDay(neededTime)) throw new TurnError("La hora no es válida.");
  if (!Number.isFinite(input.weightKg) || input.weightKg <= 0 || input.weightKg > MAX_WEIGHT_KG) {
    throw new TurnError("El peso no es válido: debe ser mayor que 0 y de hasta 100 toneladas.");
  }
  let remissionNumber: string | null = null;
  if (input.remissionNumber !== null && input.remissionNumber.trim() !== "") {
    remissionNumber = normalizeRemissionNumber(input.remissionNumber);
    if (remissionNumber === null) throw new TurnError("El número de la remisión no es válido.");
  }
  const notes = (input.notes ?? "").trim();
  if (notes.length > TEXT_MAX) throw new TurnError("La observación es demasiado larga.");
  return { remissionNumber, destination, notes: notes === "" ? null : notes, weightTons: kgToTons(input.weightKg), neededAt: neededTime === "" ? null : bogotaInstant(day.date, neededTime) };
}

export function createTurnCommands(ports: TurnPorts, clock: () => Date = () => new Date()) {
  function assertAdmin(actor: TurnActor): void {
    if (!canManageTurns(actor)) throw new ForbiddenError();
  }

  function assertUser(actor: TurnActor): void {
    if (!actor.canAdmin && !actor.canEnturn) throw new ForbiddenError();
  }

  function assertWindow({ opensAt, closesAt }: WindowInput): void {
    const problem = validateWindow(opensAt, closesAt);
    if (problem) throw new TurnError(problem);
  }

  async function dayOrFail(id: number): Promise<TurnDayRecord> {
    const day = await ports.findDay(id);
    if (!day) throw new TurnError("La jornada ya no existe. Recarga la página.");
    return day;
  }

  async function turnOrFail(id: number): Promise<TurnRecord> {
    const turn = await ports.findTurn(id);
    if (!turn) throw new TurnError("La solicitud ya no existe. Recarga la página.");
    return turn;
  }

  async function assignableVehicle(vehicleId: number): Promise<{ id: number; status: string; capacity: number | null }> {
    const vehicle = await ports.findVehicle(vehicleId);
    if (!vehicle) throw new TurnError("El vehículo ya no existe.");
    assertVehicleAssignable(vehicle.status);
    return vehicle;
  }

  /** One remission per request: no other live request may hold the number. */
  async function assertRemissionFree(number: string | null, exceptId: number | null): Promise<void> {
    if (number === null) return;
    const holder = await ports.findLiveRemission(number);
    if (holder && holder.id !== exceptId) throw new TurnError(`La remisión ${number} ya tiene una solicitud activa.`);
  }

  /** Applies an event to the stored state and writes it, refusing when the request changed meanwhile. */
  async function transition(turn: TurnRecord, event: TurnEvent, extra: Omit<TurnPatch, keyof TurnTransition> = {}): Promise<TurnTransition> {
    const state: TurnState = turn;
    const next = applyTurnEvent(state, event, clock());
    const saved = await ports.saveTransition(turn.id, turn.status, { ...next, ...extra });
    if (!saved) throw new TurnError("La solicitud cambió mientras la editabas. Recarga la página.");
    return next;
  }

  return {
    /** Opens the jornada of a date (admin; one per date). */
    async createDay(actor: TurnActor, input: { date: IsoDate } & WindowInput): Promise<void> {
      assertAdmin(actor);
      assertWindow(input);
      if (await ports.findDayByDate(input.date)) throw new TurnError("Ya existe una jornada para esa fecha.");
      await ports.insertDay({ date: input.date, opensAt: input.opensAt, closesAt: input.closesAt, createdBy: actor.userId });
    },

    /** Extends, closes early or reopens a jornada, any time (admin). */
    async updateWindow(actor: TurnActor, dayId: number, input: WindowInput): Promise<void> {
      assertAdmin(actor);
      assertWindow(input);
      await dayOrFail(dayId);
      await ports.updateDayWindow(dayId, input.opensAt, input.closesAt);
    },

    /** Creates a request (pendiente): the remission read or typed, its address, weight in kg and needed hour. */
    async enturn(actor: TurnActor, input: RequestInput & { turnDayId: number; filePath: string | null }): Promise<void> {
      assertUser(actor);
      const day = await dayOrFail(input.turnDayId);
      const now = clock();
      if (!canCreateTurn(actor, day, now)) {
        throw new TurnError(
          windowStatus(day, now) === "pending" ? "La jornada todavía no está abierta para solicitar." : "La jornada ya está cerrada.",
        );
      }
      const fields = requestFields(input, day);
      if (input.filePath !== null && !isTurnFilePath(input.filePath)) throw new TurnError("El archivo de la remisión no es válido.");
      await assertRemissionFree(fields.remissionNumber, null);
      await ports.insertTurn({ turnDayId: day.id, ...fields, filePath: input.filePath, createdBy: actor.userId });
    },

    /** Whether a live request already holds the remission number: the review marks it before saving. */
    async isRemissionTaken(actor: TurnActor, raw: string): Promise<{ number: string | null; taken: boolean }> {
      assertUser(actor);
      const number = normalizeRemissionNumber(raw);
      if (number === null) return { number: null, taken: false };
      return { number, taken: (await ports.findLiveRemission(number)) !== null };
    },

    /** Edits address, weight, hour and remission number: an admin while it is not finished, an enturnadora her own pendiente one while open. */
    async updateTurn(actor: TurnActor, turnId: number, input: RequestInput): Promise<void> {
      const turn = await turnOrFail(turnId);
      const day = await dayOrFail(turn.turnDayId);
      if (!canEditTurn(actor, turn, day, clock())) throw new ForbiddenError();
      const fields = requestFields(input, day);
      await assertRemissionFree(fields.remissionNumber, turn.id);
      const saved = await ports.updateTurn(turn.id, turn.status, fields);
      if (!saved) throw new TurnError("La solicitud cambió mientras la editabas. Recarga la página.");
    },

    /**
     * Assigns or changes the vehicle, or null to go back to pendiente (admin, any time). The expected duration
     * of the trip is saved with it (the one given, else the usual one for the address). A busy vehicle or a
     * capacity below the weight only warns.
     */
    async assign(actor: TurnActor, turnId: number, input: { vehicleId: number | null; durationMinutes?: number }): Promise<AssignResult> {
      assertAdmin(actor);
      const turn = await turnOrFail(turnId);
      const { vehicleId } = input;
      // The state machine speaks first: a request on the road cannot change vehicle whatever the vehicle is.
      applyTurnEvent(turn, { type: "assign", vehicleId }, clock());
      if (vehicleId === null) {
        await transition(turn, { type: "assign", vehicleId: null }, { estimatedDurationMinutes: null });
        return { warnings: [] };
      }
      const vehicle = await assignableVehicle(vehicleId);
      const durationMinutes = input.durationMinutes ?? estimateDurationMinutes(turn.destination, await ports.listFulfilledTrips());
      const dayTurns = await ports.listActiveTurns(turn.turnDayId);
      const warnings = assignmentWarnings({
        busyUntil: busyUntil(vehicleId, { id: turn.id, neededAt: turn.neededAt, durationMinutes }, dayTurns),
        capacity: vehicle.capacity,
        weightTons: turn.weightTons,
      });
      await transition(turn, { type: "assign", vehicleId }, { estimatedDurationMinutes: durationMinutes });
      return { warnings };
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

    /** The storage path of the remission file of a request, only for an admin and its uploader; null when there is none. */
    async fileOf(actor: TurnActor, turnId: number): Promise<string | null> {
      assertUser(actor);
      const file = await ports.findTurnFile(turnId);
      if (!file) return null;
      if (!canViewTurnFile(actor, file)) throw new ForbiddenError();
      return file.filePath;
    },
  };
}

export type TurnCommands = ReturnType<typeof createTurnCommands>;
