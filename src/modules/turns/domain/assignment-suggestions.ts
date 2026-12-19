/**
 * Trips and load of a vehicle per jornada. A trip is one request assigned to the vehicle, whatever its number of
 * stops; there is no limit of trips. The capacity is checked per trip: the tons of the request must fit in the
 * vehicle, and neither the other trips nor the day load reduce it. The day load (sum of the tons of the
 * vehicle's requests that jornada) is informative only. Pure.
 */
import { formatCapacityTons } from "@/modules/vehicles/domain/capacity";
import type { TurnStatus } from "./turn-status";

export interface SuggestionVehicle {
  id: number;
  plate: string;
  /** Tons; null when unknown. */
  capacity: number | null;
  status: string;
}

/** What a request contributes to the trips and load of its vehicle: all of them must belong to the same jornada. */
export interface LoadTurn {
  id: number;
  vehicleId: number | null;
  status: TurnStatus;
  /** The total tons of its active stops; null on old requests (counts 0). */
  weightTons: number | null;
  /** When it left; only read to tell since when a vehicle is on the road. */
  departedAt?: Date | null;
}

/** fits: it can be assigned. short: the request is heavier than the vehicle. no_capacity: the vehicle has no registered capacity. */
export type VehicleState = "fits" | "short" | "no_capacity";

export interface VehicleOption {
  vehicleId: number;
  plate: string;
  capacity: number | null;
  /** Trips the vehicle already has that day, without the request in question. */
  trips: number;
  /** Tons already assigned to the vehicle that day, without the request in question (informative). */
  load: number;
  /** Capacity minus load (negative when exceeded); null without a capacity. */
  available: number | null;
  /** Load over capacity (above 1 when exceeded); 0 without a capacity. */
  usedRatio: number;
  /** The day load is above the capacity; visual only, it never blocks. */
  exceeded: boolean;
  state: VehicleState;
  /** Tons the request lacks to fit in the vehicle (per trip); 0 when it fits or there is no capacity. */
  missing: number;
  /** Tons left in the vehicle once the request is placed; null without a capacity. */
  remaining: number | null;
  /** Since when the vehicle is on the road with an en_camino request of `turns`; informative only (never blocks or reorders). */
  onRoadSince?: Date | null;
}

/** Weights have three decimals: sums and differences are rounded back to them. */
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** The statuses whose trip and tons no longer count against the vehicle that day. */
const FREED: readonly TurnStatus[] = ["cancelado", "no_cumplido"];

const counts = (t: LoadTurn, vehicleId: number, exceptTurnId: number | null) => t.vehicleId === vehicleId && t.id !== exceptTurnId && !FREED.includes(t.status);

/** The trips of the vehicle on the day of `turns`, leaving out the request being assigned or edited. */
export function tripCount(vehicleId: number, turns: readonly LoadTurn[], exceptTurnId: number | null = null): number {
  return turns.filter((t) => counts(t, vehicleId, exceptTurnId)).length;
}

/** The tons of the vehicle on the day of `turns`, leaving out the request being assigned or edited. */
export function vehicleLoad(vehicleId: number, turns: readonly LoadTurn[], exceptTurnId: number | null = null): number {
  let load = 0;
  for (const t of turns) if (counts(t, vehicleId, exceptTurnId)) load += t.weightTons ?? 0;
  return round3(load);
}

/** How a request of `requestTons` stands against a vehicle with `trips` trips and `load` tons that day. */
export function assessCapacity(input: { plate: string; capacity: number | null; trips: number; load: number; requestTons: number; vehicleId?: number }): VehicleOption {
  const { plate, capacity, trips, load, requestTons } = input;
  const base = { vehicleId: input.vehicleId ?? 0, plate, capacity, trips, load };
  if (capacity === null) return { ...base, available: null, usedRatio: 0, exceeded: false, state: "no_capacity", missing: 0, remaining: null };
  const fits = requestTons === 0 || requestTons <= capacity;
  return {
    ...base,
    available: round3(capacity - load),
    usedRatio: capacity > 0 ? load / capacity : 0,
    exceeded: load > capacity,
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
  const onRoad = turns.find((t) => t.vehicleId === vehicle.id && t.id !== exceptTurnId && t.status === "en_camino");
  const option = assessCapacity({
    vehicleId: vehicle.id,
    plate: vehicle.plate,
    capacity: vehicle.capacity,
    trips: tripCount(vehicle.id, turns, exceptTurnId),
    load: vehicleLoad(vehicle.id, turns, exceptTurnId),
    requestTons: requestTons ?? 0,
  });
  return onRoad?.departedAt ? { ...option, onRoadSince: onRoad.departedAt } : option;
}

/** Why the request cannot go on the vehicle; null when it can. */
export function blockMessage(option: VehicleOption): string | null {
  if (option.state === "fits") return null;
  if (option.state === "no_capacity" || option.capacity === null) return `El carro ${option.plate} no tiene capacidad registrada; regístrala en Vehículos.`;
  return `El carro ${option.plate} tiene capacidad de ${formatCapacityTons(option.capacity)}; faltan ${formatCapacityTons(option.missing)}.`;
}

/**
 * Every active vehicle against a request: the ones that fit first, the tightest fit first (least left after
 * placing it in one trip) and, on a tie, the one with fewer trips that day; then the ones that do not fit, the
 * ones missing the fewest tons first; then the ones without a capacity. Ties by plate.
 */
export function rankVehicles(input: {
  requestId: number;
  requestTons: number | null;
  vehicles: readonly SuggestionVehicle[];
  turns: readonly LoadTurn[];
}): VehicleOption[] {
  const { requestId, requestTons, vehicles, turns } = input;
  const options = vehicles.filter((v) => v.status === "ACTIVE").map((v) => assessVehicle(v, requestTons, turns, requestId));
  const group: Record<VehicleState, number> = { fits: 0, short: 1, no_capacity: 2 };
  const within = (o: VehicleOption) => (o.state === "fits" ? (o.remaining ?? 0) : o.missing);
  return options.sort((a, b) => group[a.state] - group[b.state] || within(a) - within(b) || a.trips - b.trips || a.plate.localeCompare(b.plate));
}

/** "2 viajes": the trips of a vehicle on a jornada ("1 viaje" in the singular). */
export function tripsLabel(trips: number): string {
  return `${trips} ${trips === 1 ? "viaje" : "viajes"}`;
}

/** "27 de 30 t hoy": the load of the vehicle against its capacity on the jornada. */
export function dayLoadLabel(input: { load: number; capacity: number; today: boolean }): string {
  const load = String(input.load).replace(".", ",");
  return `${load} de ${formatCapacityTons(input.capacity)} ${input.today ? "hoy" : "ese día"}`;
}
