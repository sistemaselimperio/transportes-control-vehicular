/**
 * Reads of the enturnamientos. Not cached: several people enturn at once and each must see the others'
 * turns right away. The guard runs on every call.
 */
import { requireTurns } from "@/lib/session";
import { loadClientCatalog, type ClientCatalogEntry } from "@/modules/clients/infrastructure/client-repository";
import type { IsoDate } from "@/modules/shared/domain/dates";
import type { CompanyPointRow } from "../domain/company-point";
import { buildTurnBoard, type TurnBoard, type TurnView } from "../domain/turn-board";
import { isMultiDay, type TurnRange } from "../domain/turn-range";
import { formatBogotaTime } from "../domain/turn-window";
import { loadCompanyPointRows } from "../infrastructure/company-point-repository";
import { turnActorOf } from "./turn-actor";
import {
  loadAssignableVehicles,
  loadDayByDate,
  loadDaysBetween,
  loadKnownAddresses,
  loadLatestWindow,
  loadTurnRowsByDay,
  turnRepository,
  type AssignableVehicle,
} from "../infrastructure/turn-repository";

export interface TurnPageData {
  /** The jornada the controls (Horario, Enturnar) act on: the chosen day, or today for a range. */
  board: TurnBoard;
  /** The requests of every jornada in the range, by date and then as each day orders them. */
  turns: TurnView[];
  /** Active vehicles an admin can assign, with their capacity; empty for everyone else. */
  vehicles: AssignableVehicle[];
  /** Addresses already used, the forms suggest them while typing. */
  addresses: string[];
  /** The session user must link every stop to a client and finca of the catalog. */
  requiresClientLocation: boolean;
  /** The clients with their fincas, for the stops that link to the catalog; empty for whoever never edits such stops. */
  clients: ClientCatalogEntry[];
  /** The session user must link every stop to a company point. */
  requiresCompanyPoint: boolean;
  /** Sees the Puntos page: administers the turns or must pick a point. */
  canManagePoints: boolean;
  /** The company points for the stop pickers; empty for whoever never edits such stops. */
  points: CompanyPointRow[];
  /** "HH:mm" the create form starts from: the hours of the latest jornada. */
  defaultTimes: { opensTime: string; closesTime: string };
}

/** The points are optional for most of the page: if the other app's table cannot be read, the rest of the page still loads. */
async function loadPointsOrNone(): Promise<CompanyPointRow[]> {
  try {
    return await loadCompanyPointRows();
  } catch (e) {
    console.error("company points could not be read", e);
    return [];
  }
}

const FALLBACK_TIMES = { opensTime: "06:00", closesTime: "18:00" };

/** The day the controls act on: the chosen one, or today when several days are shown. */
export function controlDate(range: TurnRange, today: IsoDate): IsoDate {
  return isMultiDay(range) ? today : range.from;
}

/** The requests of a date range as the session user may see and use them. */
export async function getTurnPage(range: TurnRange, today: IsoDate, now: Date): Promise<TurnPageData> {
  const session = await requireTurns();
  const actor = turnActorOf(session);
  const [controlDay, days, vehicles, latest, addresses, history, clients, points] = await Promise.all([
    loadDayByDate(controlDate(range, today)),
    loadDaysBetween(range.from, range.to),
    actor.canAdmin ? loadAssignableVehicles() : Promise.resolve([]),
    loadLatestWindow(),
    loadKnownAddresses(),
    // Only the admin sees the duration estimates, but the board needs them for every row it builds.
    actor.canAdmin ? turnRepository.listFulfilledTrips() : Promise.resolve([]),
    // The admin edits the requests of the users that need the catalog too.
    actor.requiresClientLocation || actor.canAdmin ? loadClientCatalog() : Promise.resolve([]),
    // Same for the points: the admin edits the requests of the users that must pick one.
    actor.requiresCompanyPoint || actor.canAdmin ? loadPointsOrNone() : Promise.resolve([]),
  ]);
  const rowsByDay = await loadTurnRowsByDay(days.map((d) => d.id));
  // Each day builds its own board, so the permissions of a row follow the window of its own jornada.
  const turns = days.flatMap((day) => buildTurnBoard({ actor, day, turns: rowsByDay.get(day.id) ?? [], now, history }).turns);
  const controlTurns = controlDay ? (rowsByDay.get(controlDay.id) ?? []) : [];
  return {
    board: buildTurnBoard({ actor, day: controlDay, turns: controlTurns, now, history }),
    turns,
    vehicles,
    addresses,
    requiresClientLocation: actor.requiresClientLocation,
    requiresCompanyPoint: actor.requiresCompanyPoint,
    canManagePoints: actor.canAdmin || actor.requiresCompanyPoint,
    points,
    clients,
    defaultTimes: latest
      ? { opensTime: formatBogotaTime(latest.opensAt), closesTime: formatBogotaTime(latest.closesAt) }
      : FALLBACK_TIMES,
  };
}
