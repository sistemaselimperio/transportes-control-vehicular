/**
 * Trips of a vehicle per jornada. A trip is one request assigned to the vehicle, whatever its number of stops;
 * a vehicle makes at most {@link MAX_TRIPS_PER_DAY} per jornada, each jornada with its own quota. The capacity
 * is checked per trip: the tons of the request must fit in the vehicle, and the other trips of the day do not
 * reduce it. Pure.
 */
import { formatCapacityTons } from "@/modules/vehicles/domain/capacity";
import type { TurnStatus } from "./turn-status";

/** The most trips (requests that count) a vehicle can have on one jornada. */
export const MAX_TRIPS_PER_DAY = 3;

export interface SuggestionVehicle {
  id: number;
  plate: string;
  /** Tons; null when unknown. */
  capacity: number | null;
  status: string;
}

/** What a request contributes to the trips of its vehicle: all of them must belong to the same jornada. */
export interface LoadTurn {
  id: number;
  vehicleId: number | null;
  status: TurnStatus;
}

/**
 * fits: it can be assigned. short: the request is heavier than the vehicle. no_capacity: the vehicle has no
 * registered capacity. full: the vehicle already has the maximum of trips that day.
 */
export type VehicleState = "fits" | "short" | "no_capacity" | "full";

export interface VehicleOption {
  vehicleId: number;
  plate: string;
  capacity: number | null;
  /** Trips the vehicle already has that day, without the request in question. */
  trips: number;
  /** The request over the capacity (above 1 when it does not fit); 0 without a capacity. */
  fillRatio: number;
  state: VehicleState;
  /** Tons the request lacks to fit; 0 when it fits or there is no capacity. */
  missing: number;
  /** Tons left in the vehicle once the request is placed; null without a capacity. */
  remaining: number | null;
}

/** Weights have three decimals: differences are rounded back to them. */
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** The statuses whose trip no longer counts against the vehicle that day. */
const FREED: readonly TurnStatus[] = ["cancelado", "no_cumplido"];

/** The trips of the vehicle on the day of `turns`, leaving out the request being assigned or edited. */
export function tripCount(vehicleId: number, turns: readonly LoadTurn[], exceptTurnId: number | null = null): number {
  return turns.filter((t) => t.vehicleId === vehicleId && t.id !== exceptTurnId && !FREED.includes(t.status)).length;
}

/** How a request of `requestTons` stands against a vehicle that already has `trips` trips that day. */
export function assessCapacity(input: { plate: string; capacity: number | null; trips: number; requestTons: number; vehicleId?: number }): VehicleOption {
  const { plate, capacity, trips, requestTons } = input;
  const base = { vehicleId: input.vehicleId ?? 0, plate, capacity, trips };
  if (trips >= MAX_TRIPS_PER_DAY) {
    const fillRatio = capacity !== null && capacity > 0 ? requestTons / capacity : 0;
    return { ...base, fillRatio, state: "full", missing: 0, remaining: capacity === null ? null : round3(capacity - requestTons) };
  }
  if (capacity === null) return { ...base, fillRatio: 0, state: "no_capacity", missing: 0, remaining: null };
  const fits = requestTons === 0 || requestTons <= capacity;
  return {
    ...base,
    fillRatio: capacity > 0 ? requestTons / capacity : 0,
    state: fits ? "fits" : "short",
    missing: fits ? 0 : round3(requestTons - capacity),
    remaining: round3(capacity - requestTons),
  };
}

/** A vehicle against a request, given the turns of the jornada. */
export function assessVehicle(
  vehicle: Pick<SuggestionVehicle, "id" | "plate" | "capacity">,
  requestTons: number | null,
  turns: readonly LoadTurn[],
  exceptTurnId: number | null = null,
): VehicleOption {
  return assessCapacity({
    vehicleId: vehicle.id,
    plate: vehicle.plate,
    capacity: vehicle.capacity,
    trips: tripCount(vehicle.id, turns, exceptTurnId),
    requestTons: requestTons ?? 0,
  });
}

/** Why the request cannot go on the vehicle; null when it can. `day` is how the sentence names the jornada. */
export function blockMessage(option: VehicleOption, day: string = "ese día"): string | null {
  if (option.state === "fits") return null;
  if (option.state === "full") return `El carro ${option.plate} ya tiene ${MAX_TRIPS_PER_DAY} viajes ${day}.`;
  if (option.state === "no_capacity" || option.capacity === null) return `El carro ${option.plate} no tiene capacidad registrada; regístrala en Vehículos.`;
  return `El carro ${option.plate} tiene capacidad de ${formatCapacityTons(option.capacity)}; faltan ${formatCapacityTons(option.missing)}.`;
}

/**
 * Every active vehicle against a request: the ones that fit first, the tightest fit first (least left after
 * placing it) and, on a tie, the one with fewer trips that day; then the ones that do not fit, the ones missing
 * the fewest tons first; then the ones without a capacity; last the ones with the maximum of trips. Ties by plate.
 */
export function rankVehicles(input: {
  requestId: number;
  requestTons: number | null;
  vehicles: readonly SuggestionVehicle[];
  turns: readonly LoadTurn[];
}): VehicleOption[] {
  const { requestId, requestTons, vehicles, turns } = input;
  const options = vehicles.filter((v) => v.status === "ACTIVE").map((v) => assessVehicle(v, requestTons, turns, requestId));
  const group: Record<VehicleState, number> = { fits: 0, short: 1, no_capacity: 2, full: 3 };
  const within = (o: VehicleOption) => (o.state === "fits" ? (o.remaining ?? 0) : o.missing);
  return options.sort((a, b) => group[a.state] - group[b.state] || within(a) - within(b) || a.trips - b.trips || a.plate.localeCompare(b.plate));
}

/** "2/3 viajes hoy": the trips of the vehicle on the jornada. */
export function tripsLabel(input: { trips: number; today: boolean }): string {
  return `${input.trips}/${MAX_TRIPS_PER_DAY} viajes ${input.today ? "hoy" : "ese día"}`;
}
