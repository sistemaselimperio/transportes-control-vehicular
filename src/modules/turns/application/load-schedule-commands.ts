/**
 * Commands of the loading schedule. Every change names the version the user saw and writes only while the row
 * still has it, so nobody acts on something another person just changed. A row is never confirmed on a vehicle
 * that is inactive or cannot carry it: checked here and again by the write, with the vehicle locked.
 */
import { ForbiddenError, type LoadScheduleAccess } from "@/lib/permissions";
import type { LoadSupplier } from "@/modules/loads/domain/load-rules";
import { todayInBogota, type IsoDate } from "@/modules/shared/domain/dates";
import {
  assertSchedulable,
  canDeleteSchedule,
  canEditSchedule,
  nextScheduleStatus,
  scheduleDateProblem,
  type ScheduleEvent,
  type ScheduleStatus,
} from "../domain/load-schedule";
import { TurnError } from "../domain/turn-error";
import { assertVehicleAssignable } from "../domain/turn-rules";
import type { ScheduleInput, ScheduleSeen } from "./load-schedule-schemas";

export interface ScheduleActor {
  userId: string;
  access: LoadScheduleAccess;
}

export interface ScheduleRecord {
  id: number;
  date: IsoDate;
  /** Null when the vehicle was deleted; `plate` stays. */
  vehicleId: number | null;
  plate: string;
  /** What the proposer asked for; null on rows the admin made. */
  proposedVehicleId: number | null;
  proposedPlate: string | null;
  supplier: LoadSupplier;
  destinations: string;
  weightTons: number;
  status: ScheduleStatus;
  version: number;
}

export interface ScheduleVehicle {
  id: number;
  plate: string;
  status: string;
  capacity: number | null;
}

export type NewSchedule = Omit<ScheduleRecord, "id" | "version"> & { createdBy: string; confirmedBy: string | null; confirmedAt: Date | null };

export type ScheduleChanges = Partial<
  Omit<ScheduleRecord, "id" | "version"> & {
    confirmedBy: string;
    confirmedAt: Date;
    departedAt: Date | null;
    arrivedAt: Date | null;
    cancelledBy: string;
    cancelledAt: Date;
  }
>;

/** Makes the write re-check the vehicle (locked) before touching the row. */
export interface CapacityCheck {
  vehicleId: number;
  weightTons: number;
}

export interface ScheduleExpected {
  status: ScheduleStatus;
  version: number;
}

export interface LoadSchedulePorts {
  find(id: number): Promise<ScheduleRecord | null>;
  findVehicle(id: number): Promise<ScheduleVehicle | null>;
  insert(row: NewSchedule, guard: CapacityCheck | null): Promise<void>;
  /** False when the row no longer has the expected status and version. */
  update(id: number, expected: ScheduleExpected, changes: ScheduleChanges, guard: CapacityCheck | null): Promise<boolean>;
  remove(id: number, expected: ScheduleExpected): Promise<boolean>;
}

const CHANGED = "El viaje cambió mientras lo revisabas. Recarga la página.";

export function createLoadScheduleCommands(ports: LoadSchedulePorts, clock: () => Date = () => new Date()) {
  function assertAdmin(actor: ScheduleActor): void {
    if (actor.access !== "admin") throw new ForbiddenError();
  }

  /** The row as the user saw it. */
  async function seenRow({ id, version }: ScheduleSeen): Promise<ScheduleRecord> {
    const row = await ports.find(id);
    if (!row) throw new TurnError("El viaje ya no existe. Recarga la página.");
    if (row.version !== version) throw new TurnError(CHANGED);
    return row;
  }

  /** The vehicle of a save: active always, and able to carry the trip when the row is confirmed. */
  async function savedVehicle(vehicleId: number | null, weightTons: number, confirmed: boolean): Promise<ScheduleVehicle> {
    const vehicle = vehicleId === null ? null : await ports.findVehicle(vehicleId);
    if (!vehicle) throw new TurnError("El vehículo ya no existe. Elige otro.");
    if (confirmed) assertSchedulable(vehicle, weightTons);
    else assertVehicleAssignable(vehicle.status);
    return vehicle;
  }

  function assertDate(actor: ScheduleActor, date: IsoDate): void {
    const problem = scheduleDateProblem(actor.access, date, todayInBogota(clock()));
    if (problem) throw new TurnError(problem);
  }

  async function write(row: ScheduleRecord, changes: ScheduleChanges, guard: CapacityCheck | null = null): Promise<void> {
    if (!(await ports.update(row.id, { status: row.status, version: row.version }, changes, guard))) throw new TurnError(CHANGED);
  }

  return {
    async create(actor: ScheduleActor, input: ScheduleInput): Promise<void> {
      assertDate(actor, input.date);
      const confirmed = actor.access === "admin";
      const vehicle = await savedVehicle(input.vehicleId, input.weightTons, confirmed);
      await ports.insert(
        {
          ...input,
          plate: vehicle.plate,
          proposedVehicleId: confirmed ? null : vehicle.id,
          proposedPlate: confirmed ? null : vehicle.plate,
          status: confirmed ? "confirmado" : "por_confirmar",
          createdBy: actor.userId,
          confirmedBy: confirmed ? actor.userId : null,
          confirmedAt: confirmed ? clock() : null,
        },
        confirmed ? { vehicleId: vehicle.id, weightTons: input.weightTons } : null,
      );
    },

    async update(actor: ScheduleActor, seen: ScheduleSeen, input: ScheduleInput): Promise<void> {
      const row = await seenRow(seen);
      if (!canEditSchedule(actor.access, row.status)) throw new TurnError("Este viaje ya no se puede editar.");
      assertDate(actor, input.date);
      const confirmed = row.status === "confirmado";
      const vehicle = await savedVehicle(input.vehicleId, input.weightTons, confirmed);
      await write(
        row,
        {
          ...input,
          plate: vehicle.plate,
          // An edit by the proposer is a new proposal; the admin's keeps the original one.
          ...(actor.access === "proposer" ? { proposedVehicleId: vehicle.id, proposedPlate: vehicle.plate } : {}),
        },
        confirmed ? { vehicleId: vehicle.id, weightTons: input.weightTons } : null,
      );
    },

    /** Confirms a pending row, on `vehicleId` when the admin picks another vehicle. */
    async confirm(actor: ScheduleActor, seen: ScheduleSeen, vehicleId: number | null): Promise<void> {
      assertAdmin(actor);
      const row = await seenRow(seen);
      const status = nextScheduleStatus(row.status, "confirm");
      if (!status) throw new TurnError(CHANGED);
      const vehicle = await savedVehicle(vehicleId ?? row.vehicleId, row.weightTons, true);
      await write(
        row,
        { status, vehicleId: vehicle.id, plate: vehicle.plate, confirmedBy: actor.userId, confirmedAt: clock() },
        { vehicleId: vehicle.id, weightTons: row.weightTons },
      );
    },

    /** Salió, Llegó, their undos and Cancelar (admin). */
    async apply(actor: ScheduleActor, seen: ScheduleSeen, event: Exclude<ScheduleEvent, "confirm">): Promise<void> {
      assertAdmin(actor);
      const row = await seenRow(seen);
      const status = nextScheduleStatus(row.status, event);
      if (!status) throw new TurnError(CHANGED);
      const changes: Record<typeof event, ScheduleChanges> = {
        depart: { departedAt: clock() },
        arrive: { arrivedAt: clock() },
        undoDepart: { departedAt: null },
        undoArrive: { arrivedAt: null },
        cancel: { cancelledBy: actor.userId, cancelledAt: clock() },
      };
      await write(row, { status, ...changes[event] });
    },

    async remove(actor: ScheduleActor, seen: ScheduleSeen): Promise<void> {
      const row = await seenRow(seen);
      if (!canDeleteSchedule(actor.access, row.status)) throw new TurnError("Este viaje no se puede borrar.");
      if (!(await ports.remove(row.id, { status: row.status, version: row.version }))) throw new TurnError(CHANGED);
    },
  };
}
