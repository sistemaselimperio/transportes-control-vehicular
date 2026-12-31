/**
 * Reads of the enturnamientos. Not cached: several people enturn at once and each must see the others'
 * turns right away. The guard runs on every call.
 */
import { canSeeClientAlerts, loadScheduleAccess, parseRole } from "@/lib/permissions";
import { requireTurns } from "@/lib/session";
import { loadClientCatalog, type ClientCatalogEntry } from "@/modules/clients/infrastructure/client-repository";
import type { IsoDate } from "@/modules/shared/domain/dates";
import { computeClientAlerts, type ClientAlert } from "../domain/client-alerts";
import type { RestrictionData } from "../domain/cargo-restriction";
import type { CompanyPointRow } from "../domain/company-point";
import { enturnOptions, type EnturnOption } from "../domain/enturn-options";
import { hoursOf, type JornadaHours } from "../domain/jornada-hours";
import { nextWorkingDay } from "../domain/turn-calendar";
import { buildTurnBoard, type TurnBoard, type TurnDayRow, type TurnView } from "../domain/turn-board";
import { isMultiDay, type TurnRange } from "../domain/turn-range";
import { loadClientsLastArrival } from "../infrastructure/client-arrival-repository";
import { loadCompanyPointRows } from "../infrastructure/company-point-repository";
import { loadScheduleData, loadScheduleWarnings, type LoadScheduleData } from "./load-schedule-queries";
import { loadRestrictions } from "./cargo-restriction-queries";
import { loadMuleData, loadMuleGroups, type MuleData } from "./mule-allotment-queries";
import { resolveWeek, type MuleGroup } from "../domain/mule-allotment";
import { turnActorOf } from "./turn-actor";
import { createTurnCommands } from "./turn-commands";
import { searchTurnBoard, type TurnSearchData } from "./turn-search";
import {
  countAnticipadas,
  loadAssignableVehicles,
  loadDayByDate,
  loadDaysBetween,
  loadKnownAddresses,
  loadLatestDay,
  loadTurnRowsByDay,
  turnRepository,
  turnSearchRepository,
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
  /** The hours the create form starts from: the latest jornada's (or the defaults). */
  defaultHours: JornadaHours;
  /** Today's jornada and the next working day's (what the admin bar shows and edits); null when it does not exist. */
  reception: { todayDay: TurnDayRow | null; nextDay: TurnDayRow | null };
  /** Today and the next working day when the user may enturn on them right now, the next one first; every later date up to 30 days ahead is booked freely. */
  enturnOptions: EnturnOption[];
  /** The date the picker starts on. */
  defaultEnturnDate: IsoDate;
  /** The next jornada with how many anticipadas it already has; null when it does not exist. */
  tomorrow: { date: string; dayId: number; count: number } | null;
  /**
   * Clients without a recent arrival (the "Alertas" view). Only the dispatcher gets them: for everyone
   * else this is `null` and the data is never read.
   */
  alerts: ClientAlert[] | null;
  /** The results of the remission search over every date; `null` without one, and always for non-admins. */
  search: TurnSearchData | null;
  /** The loading schedule of the range; `null` (no "Programación" view) for whoever is neither admin nor loader. */
  schedule: LoadScheduleData | null;
  /** The assign panel's scheduled-load notices, by date and vehicle; empty for everyone but the admin. */
  scheduleWarnings: Record<string, string>;
  /** The seven days of mulas from `?semana=`, or from today, for everyone. */
  mules: MuleData;
  /** The group of each mula on the dates of the requests (admin) and of the schedule rows, by `muleKey`. */
  muleGroups: Record<string, MuleGroup>;
  /** The cargo traffic restrictions from the earliest date on screen, for everyone. */
  restrictions: RestrictionData;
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

/** Tomorrow's jornada is created on demand: if that fails the page still loads with what exists. */
async function ensureTomorrowOrNone(now: Date): Promise<void> {
  try {
    await createTurnCommands(turnRepository, () => now).ensureNextDay();
  } catch (e) {
    console.error("the next jornada could not be created", e);
  }
}

/** The day the controls act on: the chosen one, or today when several days are shown. */
export function controlDate(range: TurnRange, today: IsoDate): IsoDate {
  return isMultiDay(range) ? today : range.from;
}

/** The requests of a date range as the session user may see and use them, plus the search the URL asks for. */
export async function getTurnPage(range: TurnRange, today: IsoDate, now: Date, searchParams: { buscar?: unknown; placa?: unknown; semana?: unknown } = {}): Promise<TurnPageData> {
  const session = await requireTurns();
  const actor = turnActorOf(session);
  // Tomorrow's jornada is created the first time anybody opens the page that day (idempotent, no cron).
  await ensureTomorrowOrNone(now);
  const controlDateValue = controlDate(range, today);
  const nextDate = nextWorkingDay(today);
  const [controlDay, days, vehicles, latest, addresses, history, clients, points, todayDay, nextDay, lastArrivals] = await Promise.all([
    loadDayByDate(controlDateValue),
    loadDaysBetween(range.from, range.to),
    actor.canAdmin ? loadAssignableVehicles() : Promise.resolve([]),
    loadLatestDay(),
    loadKnownAddresses(),
    // Only the admin sees the duration estimates, but the board needs them for every row it builds.
    actor.canAdmin ? turnRepository.listFulfilledTrips() : Promise.resolve([]),
    // The admin edits the requests of the users that need the catalog too.
    actor.requiresClientLocation || actor.canAdmin ? loadClientCatalog() : Promise.resolve([]),
    // Same for the points: the admin edits the requests of the users that must pick one.
    actor.requiresCompanyPoint || actor.canAdmin ? loadPointsOrNone() : Promise.resolve([]),
    loadDayByDate(today),
    loadDayByDate(nextDate),
    // The alerts are the dispatcher's alone: nobody else even reads them.
    canSeeClientAlerts(parseRole(session.user.role)) ? loadClientsLastArrival() : Promise.resolve(null),
  ]);
  const rowsByDay = await loadTurnRowsByDay(days.map((d) => d.id));
  // Each day builds its own board, so the permissions of a row follow the window of its own jornada.
  const turns = days.flatMap((day) => buildTurnBoard({ actor, day, turns: rowsByDay.get(day.id) ?? [], now, history }).turns);
  const controlTurns = controlDay ? (rowsByDay.get(controlDay.id) ?? []) : [];
  const candidates = [todayDay, nextDay].filter((d): d is TurnDayRow => d !== null);
  const { options, defaultDate } = enturnOptions({ actor, days: candidates, today, now, controlDate: controlDateValue });
  const search = await searchTurnBoard(turnSearchRepository, { actor, params: searchParams, now, history });
  const scheduleAccess = loadScheduleAccess(parseRole(session.user.role), session.user.canAdminTurns, session.user.canEnturn);
  const [schedule, scheduleWarnings] = await Promise.all([
    scheduleAccess ? loadScheduleData(scheduleAccess, range, today) : null,
    // The dates of every request on screen, search matches included: only the admin assigns vehicles.
    actor.canAdmin ? loadScheduleWarnings([...turns, ...(search?.turns ?? [])].map((t) => t.date)) : {},
  ]);
  // The notices need the dates on screen: the requests' (assign panel, admin only) and the schedule rows'.
  const muleDates = [...(actor.canAdmin ? [...turns, ...(search?.turns ?? [])].map((t) => t.date) : []), ...(schedule?.ok ? schedule.rows.map((r) => r.date) : [])];
  const start = resolveWeek(searchParams.semana, today);
  const earliest = [today, range.from, start].reduce((min, date) => (date < min ? date : min));
  const [mules, muleGroups, restrictions] = await Promise.all([
    loadMuleData(actor.canAdmin, start, today),
    loadMuleGroups(muleDates),
    loadRestrictions({ from: earliest, today, canAdmin: actor.canAdmin }),
  ]);
  return {
    restrictions,
    mules,
    muleGroups,
    schedule,
    scheduleWarnings,
    search,
    board: buildTurnBoard({ actor, day: controlDay, turns: controlTurns, now, history }),
    turns,
    vehicles,
    addresses,
    requiresClientLocation: actor.requiresClientLocation,
    requiresCompanyPoint: actor.requiresCompanyPoint,
    canManagePoints: actor.canAdmin || actor.requiresCompanyPoint,
    points,
    clients,
    defaultHours: hoursOf(latest),
    reception: { todayDay, nextDay },
    enturnOptions: options,
    defaultEnturnDate: defaultDate,
    tomorrow: nextDay ? { date: nextDay.date, dayId: nextDay.id, count: await countAnticipadas(nextDay.id) } : null,
    alerts: lastArrivals ? computeClientAlerts(lastArrivals, today) : null,
  };
}
