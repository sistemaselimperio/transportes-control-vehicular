/** The loading schedule ("Programación"): trips typed by hand, proposed by the loader and confirmed by the admin. */
import type { LoadScheduleAccess } from "@/lib/permissions";
import type { LoadSupplier } from "@/modules/loads/domain/load-rules";
import type { IsoDate } from "@/modules/shared/domain/dates";
import { formatCapacityTons } from "@/modules/vehicles/domain/capacity";
import { TurnError } from "./turn-error";
import { assertVehicleAssignable } from "./turn-rules";

export const SCHEDULE_STATUSES = ["por_confirmar", "confirmado", "en_camino", "cumplido", "cancelado"] as const;
export type ScheduleStatus = (typeof SCHEDULE_STATUSES)[number];

export type ScheduleEvent = "confirm" | "depart" | "arrive" | "undoDepart" | "undoArrive" | "cancel";

export const DESTINATIONS_MAX = 300;

const TRANSITIONS: Record<ScheduleEvent, Partial<Record<ScheduleStatus, ScheduleStatus>>> = {
  confirm: { por_confirmar: "confirmado" },
  depart: { confirmado: "en_camino" },
  arrive: { en_camino: "cumplido" },
  undoDepart: { en_camino: "confirmado" },
  undoArrive: { cumplido: "en_camino" },
  cancel: { por_confirmar: "cancelado", confirmado: "cancelado", en_camino: "cancelado" },
};

/** The status an event leads to; null when the row is not in a status that allows it. */
export function nextScheduleStatus(status: ScheduleStatus, event: ScheduleEvent): ScheduleStatus | null {
  return TRANSITIONS[event][status] ?? null;
}

export function canEditSchedule(access: LoadScheduleAccess, status: ScheduleStatus): boolean {
  return status === "por_confirmar" || (access === "admin" && status === "confirmado");
}

/** Deleting leaves no trace: only the proposer, while nothing has been confirmed. */
export function canDeleteSchedule(access: LoadScheduleAccess, status: ScheduleStatus): boolean {
  return access === "proposer" && status === "por_confirmar";
}

export function scheduleDateProblem(access: LoadScheduleAccess, date: IsoDate, today: IsoDate): string | null {
  return access === "proposer" && date < today ? "Elige hoy o una fecha posterior." : null;
}

/** Why the vehicle cannot take this trip (only this trip's weight counts, never the day's sum). */
export function capacityProblem(weightTons: number, vehicle: { plate: string; capacity: number | null }): string | null {
  if (vehicle.capacity === null) return `El vehículo ${vehicle.plate} no tiene capacidad registrada.`;
  if (weightTons > vehicle.capacity) {
    return `El peso (${formatCapacityTons(weightTons)}) supera la capacidad del vehículo ${vehicle.plate} (${formatCapacityTons(vehicle.capacity)}).`;
  }
  return null;
}

/** What a row needs from its vehicle to be confirmed: it exists, is active and carries the trip. */
export function assertSchedulable(vehicle: { plate: string; status: string; capacity: number | null } | null | undefined, weightTons: number): void {
  if (!vehicle) throw new TurnError("El vehículo ya no existe. Elige otro.");
  assertVehicleAssignable(vehicle.status);
  const problem = capacityProblem(weightTons, vehicle);
  if (problem) throw new TurnError(problem);
}

/** The plate originally proposed, when the row now has another one ("antes GZZ184"). */
export function previousPlate(row: { plate: string; proposedPlate: string | null }): string | null {
  return row.proposedPlate !== null && row.proposedPlate !== row.plate ? row.proposedPlate : null;
}

export const warningKey = (date: IsoDate, vehicleId: number): string => `${date}|${vehicleId}`;

/** The notice of the assign panel per date and vehicle, from the confirmed and on-the-road trips. */
export function scheduleWarnings(rows: ReadonlyArray<{ date: IsoDate; vehicleId: number | null; supplier: LoadSupplier; weightTons: number }>): Record<string, string> {
  const trips: Record<string, string[]> = {};
  for (const row of rows) {
    if (row.vehicleId === null) continue;
    (trips[warningKey(row.date, row.vehicleId)] ??= []).push(`${row.supplier}, ${formatCapacityTons(row.weightTons)}`);
  }
  return Object.fromEntries(Object.entries(trips).map(([key, list]) => [key, `Ya tiene cargue programado: ${list.join(" · ")}`]));
}
