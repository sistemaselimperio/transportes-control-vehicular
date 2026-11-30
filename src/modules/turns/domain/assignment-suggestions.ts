/**
 * Which vehicles to offer for a request and what to warn about when one is picked. A vehicle is busy for a
 * request when another asignado or en_camino turn of it overlaps in time; a finished turn frees it at once.
 * Nothing here blocks an assignment: the picks only carry flags and warnings. Pure.
 */
import { formatCapacityTons } from "@/modules/vehicles/domain/capacity";
import { DEFAULT_DURATION_MINUTES } from "./duration-estimate";
import { formatBogotaClock } from "./turn-window";
import { isBusyStatus, type TurnStatus } from "./turn-status";

export interface SuggestionVehicle {
  id: number;
  plate: string;
  /** Tons; null when unknown. */
  capacity: number | null;
  status: string;
}

export interface SuggestionTurn {
  id: number;
  vehicleId: number | null;
  status: TurnStatus;
  /** Null when the request has no hour. */
  neededAt: Date | null;
  /** When the vehicle left (en_camino); the turn counts from here instead of the needed hour. */
  departedAt: Date | null;
  estimatedDurationMinutes: number | null;
}

export interface SuggestionRequest {
  id: number;
  /** Null when it has no hour: then nothing can overlap it. */
  neededAt: Date | null;
  /** Tons; null for an old request without a weight. */
  weightTons: number | null;
  durationMinutes: number;
}

export interface VehicleSuggestion {
  vehicleId: number;
  plate: string;
  capacity: number;
  /** The latest end of the turns that overlap this request; null when the vehicle is free. */
  busyUntil: Date | null;
  insufficientCapacity: boolean;
}

const MINUTE = 60_000;

/** The span a turn occupies its vehicle; null when it has neither a departure nor an hour (it never makes it busy). */
function endOf(turn: SuggestionTurn): { start: Date; end: Date } | null {
  const start = turn.departedAt ?? turn.neededAt;
  if (start === null) return null;
  return { start, end: new Date(start.getTime() + (turn.estimatedDurationMinutes ?? DEFAULT_DURATION_MINUTES) * MINUTE) };
}

/** The end of the latest turn of the vehicle that overlaps [start, end) of the request, or null (also when it has no hour). */
export function busyUntil(
  vehicleId: number,
  request: Pick<SuggestionRequest, "id" | "neededAt" | "durationMinutes">,
  turns: readonly SuggestionTurn[],
): Date | null {
  const start = request.neededAt;
  if (start === null) return null;
  const end = new Date(start.getTime() + request.durationMinutes * MINUTE);
  let latest: Date | null = null;
  for (const turn of turns) {
    if (turn.id === request.id || turn.vehicleId !== vehicleId || !isBusyStatus(turn.status)) continue;
    const other = endOf(turn);
    if (other && other.start < end && start < other.end && (latest === null || other.end > latest)) latest = other.end;
  }
  return latest;
}

/**
 * Active vehicles with a known capacity (parked or sold ones never come), in four groups: free and big enough,
 * busy and big enough, free but too small, busy and too small. Inside a group the smallest capacity first
 * (closest fit), then the plate.
 */
export function suggestVehicles(input: {
  request: SuggestionRequest;
  vehicles: readonly SuggestionVehicle[];
  turns: readonly SuggestionTurn[];
}): VehicleSuggestion[] {
  const { request, vehicles, turns } = input;
  const suggestions = vehicles.flatMap((v): VehicleSuggestion[] =>
    v.status === "ACTIVE" && v.capacity !== null
      ? [
          {
            vehicleId: v.id,
            plate: v.plate,
            capacity: v.capacity,
            busyUntil: busyUntil(v.id, request, turns),
            insufficientCapacity: request.weightTons !== null && v.capacity < request.weightTons,
          },
        ]
      : [],
  );
  const group = (s: VehicleSuggestion) => (s.insufficientCapacity ? 2 : 0) + (s.busyUntil !== null ? 1 : 0);
  return suggestions.sort((a, b) => group(a) - group(b) || a.capacity - b.capacity || a.plate.localeCompare(b.plate));
}

/** The non-blocking warnings for the admin about the vehicle picked for a request. */
export function assignmentWarnings(input: { busyUntil: Date | null; capacity: number | null; weightTons: number | null }): string[] {
  const warnings: string[] = [];
  if (input.busyUntil !== null) warnings.push(`Atención: ese vehículo está ocupado hasta las ${formatBogotaClock(input.busyUntil)}.`);
  if (input.weightTons !== null) {
    if (input.capacity === null) warnings.push("Atención: ese vehículo está sin capacidad registrada.");
    else if (input.capacity < input.weightTons) {
      warnings.push(
        `Atención: la capacidad del vehículo (${formatCapacityTons(input.capacity)}) es menor que el peso de la solicitud (${formatCapacityTons(input.weightTons)}).`,
      );
    }
  }
  return warnings;
}
