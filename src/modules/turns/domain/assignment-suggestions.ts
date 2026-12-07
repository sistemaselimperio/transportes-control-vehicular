/**
 * Accumulated capacity of a vehicle per jornada. The load of a vehicle on a day is the sum of the tons of the
 * requests of that day assigned to it, except cancelled and not fulfilled ones; what is left is its capacity
 * minus that load. A request that does not fit in what is left cannot be assigned. Pure.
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

/** What a request contributes to the load of its vehicle: all of them must belong to the same jornada. */
export interface LoadTurn {
  id: number;
  vehicleId: number | null;
  status: TurnStatus;
  /** The total tons of its active stops; null on old requests (counts 0). */
  weightTons: number | null;
}

/** fits: it can be assigned. short: it does not fit in what is left. no_capacity: the vehicle has no registered capacity. */
export type VehicleState = "fits" | "short" | "no_capacity";

export interface VehicleOption {
  vehicleId: number;
  plate: string;
  capacity: number | null;
  /** Tons already assigned to the vehicle that day, without the request in question. */
  load: number;
  /** Capacity minus load (negative when exceeded); null without a capacity. */
  available: number | null;
  /** Load over capacity (above 1 when exceeded); 0 without a capacity. */
  usedRatio: number;
  /** The load is above the capacity (it was lowered after assigning). */
  exceeded: boolean;
  state: VehicleState;
  /** Tons the request lacks to fit; 0 when it fits or there is no capacity. */
  missing: number;
  /** Tons left once the request is placed; null without a capacity. */
  remaining: number | null;
}

/** Weights have three decimals: sums and differences are rounded back to them. */
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** The statuses whose tons still count against the vehicle that day. */
const FREED: readonly TurnStatus[] = ["cancelado", "no_cumplido"];

/** The tons of the vehicle on the day of `turns`, leaving out the request being assigned or edited. */
export function vehicleLoad(vehicleId: number, turns: readonly LoadTurn[], exceptTurnId: number | null = null): number {
  let load = 0;
  for (const t of turns) {
    if (t.vehicleId !== vehicleId || t.id === exceptTurnId || FREED.includes(t.status)) continue;
    load += t.weightTons ?? 0;
  }
  return round3(load);
}

/** How a request of `requestTons` stands against a vehicle that already carries `load` that day. */
export function assessCapacity(input: { plate: string; capacity: number | null; load: number; requestTons: number; vehicleId?: number }): VehicleOption {
  const { plate, capacity, load, requestTons } = input;
  const base = { vehicleId: input.vehicleId ?? 0, plate, capacity, load };
  if (capacity === null) {
    return { ...base, available: null, usedRatio: 0, exceeded: false, state: "no_capacity", missing: 0, remaining: null };
  }
  const available = round3(capacity - load);
  const fits = requestTons === 0 || requestTons <= available;
  return {
    ...base,
    available,
    usedRatio: capacity > 0 ? load / capacity : 0,
    exceeded: load > capacity,
    state: fits ? "fits" : "short",
    missing: fits ? 0 : round3(requestTons - available),
    remaining: round3(available - requestTons),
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
    load: vehicleLoad(vehicle.id, turns, exceptTurnId),
    requestTons: requestTons ?? 0,
  });
}

/** Why the request cannot go on the vehicle; null when it can. `day` is how the sentence names the jornada. */
export function blockMessage(option: VehicleOption, day: string = "ese día"): string | null {
  if (option.state === "fits") return null;
  if (option.state === "no_capacity") return `El carro ${option.plate} no tiene capacidad registrada; regístrala en Vehículos.`;
  const left = formatCapacityTons(Math.max(0, option.available ?? 0));
  return `El carro ${option.plate} solo tiene ${left} disponibles ${day} (faltan ${formatCapacityTons(option.missing)}).`;
}

/**
 * Every active vehicle against a request: the ones that fit first, the tightest fit first (least left after
 * placing it); then the ones that do not fit, the ones missing the fewest tons first; then the ones without
 * a capacity. Ties by plate.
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
  return options.sort((a, b) => group[a.state] - group[b.state] || within(a) - within(b) || a.plate.localeCompare(b.plate));
}

/** "27 de 30 t hoy": the load of the vehicle against its capacity on the jornada. */
export function dayLoadLabel(input: { load: number; capacity: number; today: boolean }): string {
  const load = String(input.load).replace(".", ",");
  return `${load} de ${formatCapacityTons(input.capacity)} ${input.today ? "hoy" : "ese día"}`;
}
