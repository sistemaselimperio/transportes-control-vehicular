/** How long a trip to an address usually takes, from the turns already fulfilled there. Pure. */
import { normalizeAddress } from "./remission";
import type { TurnStatus } from "./turn-status";

/** Used when there is no history for the address. */
export const DEFAULT_DURATION_MINUTES = 120;
const SAMPLE_SIZE = 5;
/** Longest duration Leidy may set: a full day. */
export const MAX_DURATION_MINUTES = 24 * 60;

export interface TripRecord {
  destination: string;
  status: TurnStatus;
  departedAt: Date | null;
  arrivedAt: Date | null;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/** The median (arrivedAt - departedAt, in minutes) of the last 5 fulfilled turns to the same address; 120 when there are none. */
export function estimateDurationMinutes(address: string, history: readonly TripRecord[]): number {
  const key = normalizeAddress(address);
  const trips = history
    .filter((t): t is TripRecord & { departedAt: Date; arrivedAt: Date } =>
      t.status === "cumplido" && t.departedAt !== null && t.arrivedAt !== null && t.arrivedAt > t.departedAt && normalizeAddress(t.destination) === key,
    )
    .sort((a, b) => b.arrivedAt.getTime() - a.arrivedAt.getTime())
    .slice(0, SAMPLE_SIZE)
    .map((t) => Math.round((t.arrivedAt.getTime() - t.departedAt.getTime()) / 60_000));
  return trips.length === 0 ? DEFAULT_DURATION_MINUTES : median(trips);
}
