/**
 * The remission search over every date: finds the requests, then builds the board of each of their jornadas so
 * each row keeps the permissions of its own day.
 */
import type { TripRecord } from "../domain/duration-estimate";
import { buildTurnBoard, type TurnDayRow, type TurnRow, type TurnView } from "../domain/turn-board";
import type { TurnActor } from "../domain/turn-rules";
import { TURN_SEARCH_LIMIT, turnSearchRequest, type TurnSearch } from "../domain/turn-search";

export interface TurnSearchPorts {
  /** The matching requests, newest first (jornada date, then creation), at most `limit`. */
  searchTurnIds(search: TurnSearch, limit: number): Promise<Array<{ id: number; turnDayId: number }>>;
  loadDaysByIds(ids: readonly number[]): Promise<TurnDayRow[]>;
  loadTurnRowsByDay(dayIds: readonly number[], options: { includeCancelled: boolean }): Promise<Map<number, TurnRow[]>>;
  /** Every plate some request has, whatever its date or status. */
  listPlatesWithTurns(): Promise<string[]>;
}

export interface TurnSearchData {
  /** The term searched and the plate it was narrowed to (empty for every vehicle). */
  query: string;
  plate: string;
  /** The matching requests, newest first. */
  turns: TurnView[];
  /** Every request of the jornadas of the matches: what the assignment weighs, never listed. */
  jornadaTurns: TurnView[];
  hasMore: boolean;
  plates: string[];
}

export async function searchTurnBoard(
  ports: TurnSearchPorts,
  input: { actor: TurnActor; params: { buscar?: unknown; placa?: unknown }; now: Date; history: readonly TripRecord[] },
): Promise<TurnSearchData | null> {
  const { actor, params, now, history } = input;
  const search = turnSearchRequest(actor, params);
  if (!search) return null;
  const [found, plates] = await Promise.all([ports.searchTurnIds(search, TURN_SEARCH_LIMIT + 1), ports.listPlatesWithTurns()]);
  const shown = found.slice(0, TURN_SEARCH_LIMIT);
  const dayIds = [...new Set(shown.map((t) => t.turnDayId))];
  const [days, rowsByDay] = await Promise.all([ports.loadDaysByIds(dayIds), ports.loadTurnRowsByDay(dayIds, { includeCancelled: true })]);
  const jornadaTurns = days.flatMap((day) => buildTurnBoard({ actor, day, turns: rowsByDay.get(day.id) ?? [], now, history }).turns);
  const byId = new Map(jornadaTurns.map((t) => [t.id, t]));
  return {
    query: search.term,
    plate: search.plate,
    turns: shown.flatMap((t) => byId.get(t.id) ?? []),
    jornadaTurns,
    hasMore: found.length > TURN_SEARCH_LIMIT,
    plates,
  };
}
