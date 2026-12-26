/**
 * Read-only queries behind the MCP tools (the writes are in `turn-mcp-writes`). They never write (unlike the page's `getTurnPage`, which creates
 * tomorrow's jornada) and take the user instead of reading a cookie session. Every query checks the
 * permission itself, whatever tools were listed.
 */
import { daysBetween, todayInBogota, type IsoDate } from "@/modules/shared/domain/dates";
import { rankVehicles, type SuggestionVehicle } from "@/modules/turns/domain/assignment-suggestions";
import { computeClientAlerts, type ClientLastArrival } from "@/modules/turns/domain/client-alerts";
import { normalizeAddress } from "@/modules/turns/domain/remission";
import type { TurnDayRow, TurnRow } from "@/modules/turns/domain/turn-board";
import { activeStops, stopPlaceText } from "@/modules/turns/domain/turn-stops";
import { formatBogotaTime } from "@/modules/turns/domain/turn-window";
import { filterByPlace, placeGroups } from "@/modules/turns/ui/turn-view-model";
import { assertAllowed, assertDate, clampLimit, McpQueryError, paginate, type McpUser } from "./mcp-access";

export interface McpRepository {
  loadDayByDate(date: IsoDate): Promise<TurnDayRow | null>;
  loadDaysBetween(from: IsoDate, to: IsoDate): Promise<TurnDayRow[]>;
  loadTurnRowsByDay(dayIds: readonly number[]): Promise<Map<number, TurnRow[]>>;
  /** The jornada of a request that was not cancelled; null when there is no such request. */
  findTurnDayId(turnId: number): Promise<number | null>;
  loadAssignableVehicles(): Promise<SuggestionVehicle[]>;
  loadClientsLastArrival(): Promise<ClientLastArrival[]>;
}

/** Longest range of `turnos_por_fecha`, counting both ends. */
export const MAX_QUERY_DAYS = 31;
export const DEFAULT_SUGGESTIONS = 10;

/** "2026-12-23 08:30" in Bogotá. */
export const localDateTime = (instant: Date | null | undefined) => (instant ? `${todayInBogota(instant)} ${formatBogotaTime(instant)}` : null);

/** The requests with a stop in a city or at a place whose name contains `query` (case and accents ignored). */
function matchingPlace(turns: readonly TurnRow[], query: string): TurnRow[] {
  const wanted = normalizeAddress(query);
  if (wanted === "") return [...turns];
  const matches = (text: string) => normalizeAddress(text).includes(wanted);
  const values = placeGroups(turns).flatMap((group) => (matches(group.city) ? [group.value] : group.places.filter((p) => matches(p.label)).map((p) => p.value)));
  const kept = new Set(values.flatMap((value) => filterByPlace(turns, value)).map((t) => t.id));
  return turns.filter((t) => kept.has(t.id));
}

export function describeTurn(turn: TurnRow) {
  const stops = activeStops(turn.stops).map((stop) => ({ parada_id: stop.id, lugar: stopPlaceText(stop), remision: stop.remissionNumber, toneladas: stop.weightTons }));
  return {
    id: turn.id,
    estado: turn.status,
    origen: turn.origin,
    vehiculo: turn.plate,
    solicitante: turn.createdByName,
    hora_requerida: localDateTime(turn.neededAt),
    salida: localDateTime(turn.departedAt),
    llegada: localDateTime(turn.arrivedAt),
    // Old requests have no stops: their own place, remission and weight stand for the only one.
    paradas: turn.stops.length > 0 ? stops : [{ parada_id: null, lugar: turn.destination, remision: turn.remissionNumber, toneladas: turn.weightTons }],
  };
}

export function createTurnMcpQueries(repository: McpRepository, now: () => Date) {
  const today = () => todayInBogota(now());

  return {
    async turnsByDate(user: McpUser, input: { desde: string; hasta?: string; lugar?: string; limite?: number; offset?: number }) {
      assertAllowed(user, "turnos_por_fecha");
      const from = assertDate(input.desde);
      const to = assertDate(input.hasta ?? input.desde);
      if (to < from) throw new McpQueryError("La fecha final es anterior a la inicial.");
      if (daysBetween(from, to) >= MAX_QUERY_DAYS) throw new McpQueryError(`El rango máximo es de ${MAX_QUERY_DAYS} días.`);

      const days = await repository.loadDaysBetween(from, to);
      const rowsByDay = await repository.loadTurnRowsByDay(days.map((d) => d.id));
      const dateById = new Map(days.map((d) => [d.id, d.date]));
      const dayOfTurn = new Map(days.flatMap((d) => (rowsByDay.get(d.id) ?? []).map((t) => [t.id, d.id] as const)));
      const all = days.flatMap((d) => rowsByDay.get(d.id) ?? []);
      const { page, ...paging } = paginate(matchingPlace(all, input.lugar ?? ""), input);

      const groups = new Map<IsoDate, ReturnType<typeof describeTurn>[]>();
      for (const turn of page) {
        const date = dateById.get(dayOfTurn.get(turn.id)!)!;
        groups.set(date, [...(groups.get(date) ?? []), describeTurn(turn)]);
      }
      return { desde: from, hasta: to, ...paging, dias: [...groups].map(([fecha, solicitudes]) => ({ fecha, solicitudes })) };
    },

    async pendingRequests(user: McpUser, input: { fecha?: string; limite?: number; offset?: number }) {
      assertAllowed(user, "solicitudes_pendientes");
      const date = input.fecha === undefined ? today() : assertDate(input.fecha);
      const day = await repository.loadDayByDate(date);
      const rows = day ? ((await repository.loadTurnRowsByDay([day.id])).get(day.id) ?? []) : [];
      const { page, ...paging } = paginate(rows.filter((t) => t.status === "pendiente"), input);
      return { fecha: date, ...paging, solicitudes: page.map(describeTurn) };
    },

    async clientAlerts(user: McpUser, input: { limite?: number; offset?: number }) {
      assertAllowed(user, "alertas_clientes");
      const { page, ...paging } = paginate(computeClientAlerts(await repository.loadClientsLastArrival(), today()), input);
      return { ...paging, clientes: page.map((a) => ({ cliente: a.name, nit: a.nit, ultima_llegada: a.lastArrivalDate, dias: a.daysSince })) };
    },

    async suggestVehicles(user: McpUser, input: { solicitud_id: number; limite?: number }) {
      assertAllowed(user, "sugerir_vehiculo");
      const dayId = await repository.findTurnDayId(input.solicitud_id);
      const rows = dayId === null ? [] : ((await repository.loadTurnRowsByDay([dayId])).get(dayId) ?? []);
      const request = rows.find((t) => t.id === input.solicitud_id);
      if (!request) throw new McpQueryError(`La solicitud ${input.solicitud_id} no existe o fue cancelada.`);
      if (request.status !== "pendiente" && request.status !== "asignado") {
        throw new McpQueryError("Solo se sugieren vehículos para una solicitud pendiente o asignada.");
      }
      const ranked = rankVehicles({ requestId: request.id, requestTons: request.weightTons, vehicles: await repository.loadAssignableVehicles(), turns: rows });
      return {
        solicitud_id: request.id,
        toneladas: request.weightTons,
        total: ranked.length,
        vehiculos: ranked.slice(0, clampLimit(input.limite, DEFAULT_SUGGESTIONS)).map((v) => ({
          placa: v.plate,
          estado: v.state,
          capacidad: v.capacity,
          viajes: v.trips,
          carga_dia: v.load,
          disponible: v.available,
          faltan: v.missing,
          excedido: v.exceeded,
          en_camino_desde: localDateTime(v.onRoadSince),
        })),
      };
    },
  };
}

export type TurnMcpQueries = ReturnType<typeof createTurnMcpQueries>;
