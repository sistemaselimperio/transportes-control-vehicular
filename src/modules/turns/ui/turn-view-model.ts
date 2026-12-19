/** Pure view logic of the enturnamientos screen: labels, tones, counts and filters. No React here. */
import { daysBetween, formatShortDate, type IsoDate } from "@/modules/shared/domain/dates";
import { formatCapacityTons } from "@/modules/vehicles/domain/capacity";
import { tripsLabel, type VehicleOption } from "../domain/assignment-suggestions";
import { STATUS_LABELS, TURN_STATUSES, type TurnStatus } from "../domain/turn-status";
import { kgToTons, normalizeAddress, parseWeightKg } from "../domain/remission";
import { dayWindowOf, earlyWindowOf, windowStatus, type JornadaWindows, type WindowOrigin, type WindowStatus } from "../domain/turn-rules";
import { activeStops, stopPlaceText, type StopRow } from "../domain/turn-stops";
import { townIn } from "../domain/town";
import { earlyWindowRunsToday, nextWorkingDay } from "../domain/turn-calendar";
import { formatBogotaClock, formatBogotaTime } from "../domain/turn-window";

export type StatusTone = "warning" | "info" | "progress" | "success" | "danger" | "muted";
export type StatusIconKey = "clock" | "truck" | "route" | "check" | "x" | "ban";

export interface StatusMeta {
  label: string;
  tone: StatusTone;
  icon: StatusIconKey;
}

const META: Record<TurnStatus, Omit<StatusMeta, "label">> = {
  pendiente: { tone: "warning", icon: "clock" },
  asignado: { tone: "info", icon: "truck" },
  en_camino: { tone: "progress", icon: "route" },
  cumplido: { tone: "success", icon: "check" },
  no_cumplido: { tone: "danger", icon: "x" },
  cancelado: { tone: "muted", icon: "ban" },
};

export function statusMeta(status: TurnStatus): StatusMeta {
  return { label: STATUS_LABELS[status], ...META[status] };
}


/** "lunes, 30 de noviembre de 2026" from "2026-11-30"; the raw text when it is not a date. */
export function formatDayHeading(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(y, (m ?? 1) - 1, d));
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(date);
}

/** The statuses the day summary counts (cancelled requests are not part of the day). */
export const SUMMARY_STATUSES = ["pendiente", "asignado", "en_camino", "cumplido", "no_cumplido"] as const satisfies readonly TurnStatus[];

const SUMMARY_LABELS: Record<(typeof SUMMARY_STATUSES)[number], string> = {
  pendiente: "Pendientes",
  asignado: "Asignadas",
  en_camino: "En camino",
  cumplido: "Cumplidas",
  no_cumplido: "No cumplidas",
};

export function countByStatus(turns: ReadonlyArray<{ status: TurnStatus }>): Record<TurnStatus, number> {
  const counts = Object.fromEntries(TURN_STATUSES.map((s) => [s, 0])) as Record<TurnStatus, number>;
  for (const turn of turns) counts[turn.status] += 1;
  return counts;
}

export function summaryItems(turns: ReadonlyArray<{ status: TurnStatus }>) {
  const counts = countByStatus(turns);
  return SUMMARY_STATUSES.map((status) => ({ status, label: SUMMARY_LABELS[status], count: counts[status] }));
}

export type TurnFilter = "activas" | "todas" | (typeof SUMMARY_STATUSES)[number];

export const DEFAULT_TURN_FILTER: TurnFilter = "activas";

export const TURN_FILTERS: ReadonlyArray<{ key: TurnFilter; label: string }> = [
  { key: "activas", label: "Activas" },
  { key: "todas", label: "Todas" },
  ...SUMMARY_STATUSES.map((status) => ({ key: status, label: SUMMARY_LABELS[status] })),
];

const ACTIVE: readonly TurnStatus[] = ["pendiente", "asignado", "en_camino"];

export function filterTurns<T extends { status: TurnStatus }>(turns: readonly T[], filter: TurnFilter): T[] {
  if (filter === "todas") return [...turns];
  if (filter === "activas") return turns.filter((t) => ACTIVE.includes(t.status));
  return turns.filter((t) => t.status === filter);
}

/**
 * The lines the assign panel writes about a vehicle: what is left of its capacity that day (or "Excedido", visual
 * only), its trips of the jornada ("1 viaje") and why it cannot take the request (null when it can).
 */
export function vehicleStatusText(o: VehicleOption): { summary: string; trips: string; reason: string | null; onRoad: string | null } {
  const trips = tripsLabel(o.trips);
  const onRoad = o.onRoadSince ? `En camino desde ${formatBogotaClock(o.onRoadSince)}` : null;
  if (o.state === "no_capacity" || o.capacity === null) return { summary: "Sin capacidad registrada", trips, reason: null, onRoad };
  const summary = o.exceeded ? `Excedido: ${formatCapacityTons(o.load)} de ${formatCapacityTons(o.capacity)}` : `Disponible ${formatCapacityTons(o.available ?? 0)} de ${formatCapacityTons(o.capacity)}`;
  return { summary, trips, reason: o.state === "short" ? `Faltan ${formatCapacityTons(o.missing)}` : null, onRoad };
}

/** Plates compare without spaces, dashes or case: "trn-084" finds "TRN084"; any part of the plate matches. */
export function matchesPlate(plate: string, query: string): boolean {
  const normalize = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return normalize(plate).includes(normalize(query));
}

// No trailing zeros: the remissions print kilograms with a comma for thousands ("5,000.00 kg"), so "5,000 t" would read as five thousand.
const TONS_FORMAT = new Intl.NumberFormat("es-CO", { minimumFractionDigits: 0, maximumFractionDigits: 3 });

/** "5 t" / "4,2 t" for the kilograms typed in the weight field; null when it is blank or not a valid weight. */
export function formatWeightTons(rawKg: string): string | null {
  const kg = parseWeightKg(rawKg);
  return kg === null ? null : `${TONS_FORMAT.format(kgToTons(kg))} t`;
}

export interface ReviewValues {
  remissionNumber: string;
  address: string;
  weightKg: string;
}

/** Which AI-filled values the user changed since the reading (a value the AI left blank is never "edited"). */
export function editedFields(ai: ReviewValues | null, current: ReviewValues): Record<keyof ReviewValues, boolean> {
  const changed = (key: keyof ReviewValues) => ai !== null && ai[key].trim() !== "" && ai[key].trim() !== current[key].trim();
  return { remissionNumber: changed("remissionNumber"), address: changed("address"), weightKg: changed("weightKg") };
}

/** The toast shown when a remission number already belongs to a live request. */
export function remissionTakenMessage(number: string): string {
  return `La remisión ${number} ya se encuentra registrada en otra solicitud activa.`;
}

export type RemissionCheckState = "idle" | "checking" | "available" | "taken";

/** What to tell the user about the remission number: only an exact, finished check says "available". */
export function remissionCheckState(input: { value: string; checking: boolean; taken: string | null; checkedNumber: string | null }): RemissionCheckState {
  const value = input.value.trim();
  if (value === "") return "idle";
  if (input.checking) return "checking";
  if (input.taken) return "taken";
  return input.checkedNumber !== null && input.checkedNumber === value ? "available" : "idle";
}

/** The requests the actor created when the "Solo las mías" switch is on; all of them otherwise. */
export function filterOwn<T extends { isOwn: boolean }>(turns: readonly T[], onlyMine: boolean): T[] {
  return onlyMine ? turns.filter((t) => t.isOwn) : [...turns];
}

export type NextAction = "assign" | "depart" | "arrive";

const NEXT_ACTION_LABELS: Record<NextAction, string> = { assign: "Asignar", depart: "Salió", arrive: "Llegó" };

export function nextActionLabel(action: NextAction): string {
  return NEXT_ACTION_LABELS[action];
}

/** The one step a request needs next by status, when the actor may take it. */
export function nextAction(turn: { status: TurnStatus; canAssign: boolean; canDepart: boolean; canArrive: boolean }): NextAction | null {
  if (turn.status === "pendiente" && turn.canAssign) return "assign";
  if (turn.status === "asignado" && turn.canDepart) return "depart";
  if (turn.status === "en_camino" && turn.canArrive) return "arrive";
  return null;
}

/** The statuses with their own counter. The trip steps (en camino, cumplida, no cumplida) are hidden for now, like their buttons. */
const COUNTER_STATUSES = ["pendiente", "asignado"] as const satisfies ReadonlyArray<(typeof SUMMARY_STATUSES)[number]>;

/** The clickable counters that filter the table: the active view, the pending and assigned counts, and all. */
export function counterItems(turns: ReadonlyArray<{ status: TurnStatus }>): Array<{ key: TurnFilter; label: string; count: number }> {
  const counts = countByStatus(turns);
  return [
    { key: "activas", label: "Activas", count: filterTurns(turns, "activas").length },
    ...COUNTER_STATUSES.map((status) => ({ key: status as TurnFilter, label: SUMMARY_LABELS[status], count: counts[status] })),
    { key: "todas", label: "Todas", count: turns.length },
  ];
}

/** The value of the place filter that keeps every request. */
export const ALL_PLACES = "";

/** The city of a place: the last line reads "Chiquinquirá - Boyacá". Null when the place has no such line. */
export function cityOf(destination: string): string | null {
  const lines = destination.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return null;
  const city = lines[lines.length - 1].split(" - ")[0].trim();
  return city === "" ? null : city;
}

/** The address part of a place: every line but the city one. */
function streetOf(destination: string): string {
  const lines = destination.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const street = cityOf(destination) === null ? lines : lines.slice(0, -1);
  return street.join(" ").replace(/\s+/g, " ");
}

const NO_CITY = "Sin ciudad";
const cityValue = (city: string | null) => `ciudad:${normalizeAddress(city ?? "")}`;
const placeValue = (text: string) => `lugar:${normalizeAddress(text)}`;

export interface PlaceGroup {
  /** The city name, or "Sin ciudad". */
  city: string;
  /** The filter value that keeps the whole city. */
  value: string;
  places: Array<{ label: string; value: string }>;
}

/** What the place filter reads of a request: its stops (any active one counts), or its place when it has none. */
export interface PlacedTurn {
  destination: string;
  stops: ReadonlyArray<Pick<StopRow, "position" | "status" | "destination" | "location" | "point">>;
}

/** One place of a request as the filter sees it: what identifies it, its city and how the list names it. */
interface PlaceEntry {
  text: string;
  city: string | null;
  label: string;
}

/** A place typed or read from a remission: its city is on its last line. */
const addressEntry = (place: string): PlaceEntry => ({ text: place, city: townOf(place), label: streetOf(place) });

/** The town of a place: the remission's "Ciudad - Departamento" line, else a town named anywhere in it. */
function townOf(place: string): string | null {
  return cityOf(place) ?? townIn(place);
}

/**
 * The places of a request, one per active stop; the request's own place when it has no stops. A company
 * point is listed by its label, under the city of its address (when it has one).
 */
function placesOf(turn: PlacedTurn): PlaceEntry[] {
  const entries = activeStops(turn.stops).flatMap((stop): PlaceEntry[] => {
    if (stop.point) return [{ text: stop.point.label, city: townOf(stop.point.address ?? "") ?? townIn(stop.point.label), label: stop.point.label }];
    const place = stopPlaceText(stop);
    return place === "" ? [] : [addressEntry(place)];
  });
  if (entries.length > 0) return entries;
  return turn.destination === "" ? [] : [addressEntry(turn.destination)];
}

/**
 * The places of the requests grouped by city for the place filter: cities sorted, the places without a
 * city last; each place once (case, accents and spaces ignored), sorted by its address. Every active
 * stop of a request adds its place.
 */
export function placeGroups(turns: readonly PlacedTurn[]): PlaceGroup[] {
  const groups = new Map<string, PlaceGroup>();
  const seen = new Set<string>();
  for (const entry of turns.flatMap(placesOf)) {
    const value = placeValue(entry.text);
    if (value === "lugar:" || seen.has(value)) continue;
    seen.add(value);
    const key = cityValue(entry.city);
    const group = groups.get(key) ?? { city: entry.city ?? NO_CITY, value: key, places: [] };
    group.places.push({ label: entry.label, value });
    groups.set(key, group);
  }
  const sorted = [...groups.values()].sort((a, b) => Number(a.value === "ciudad:") - Number(b.value === "ciudad:") || a.city.localeCompare(b.city, "es"));
  for (const group of sorted) group.places.sort((a, b) => a.label.localeCompare(b.label, "es"));
  return sorted;
}

/** The requests with a stop in a city ("ciudad:…") or at one place ("lugar:…"); all of them for {@link ALL_PLACES}. */
export function filterByPlace<T extends PlacedTurn>(turns: readonly T[], value: string): T[] {
  if (value === ALL_PLACES) return [...turns];
  const keyOf = value.startsWith("ciudad:") ? (e: PlaceEntry) => cityValue(e.city) : (e: PlaceEntry) => placeValue(e.text);
  return turns.filter((t) => placesOf(t).some((entry) => keyOf(entry) === value));
}

/** The text of the range button: "Hoy", "2 dic" or "28 nov – 4 dic". */
export function rangeLabel(range: { from: string; to: string }, today: string): string {
  if (range.from === range.to) return range.from === today ? "Hoy" : formatShortDate(range.from);
  return `${formatShortDate(range.from)} – ${formatShortDate(range.to)}`;
}

export type JornadaTone = WindowStatus | "none";

/** "Día antes" / "Mismo día": the window a request was made in. */
export function originLabel(origin: WindowOrigin): string {
  return origin === "anticipada" ? "Día antes" : "Mismo día";
}

/** How many requests were made in each window. */
export function originCounts(turns: ReadonlyArray<{ origin: WindowOrigin }>): Record<WindowOrigin, number> {
  const counts: Record<WindowOrigin, number> = { anticipada: 0, del_dia: 0 };
  for (const turn of turns) counts[turn.origin] += 1;
  return counts;
}

/** "2 del día antes / 1 del mismo día". */
export function originSummaryText(counts: Record<WindowOrigin, number>): string {
  return `${counts.anticipada} del día antes / ${counts.del_dia} del mismo día`;
}

/** "Lunes 14 dic": the weekday and short date of a day. */
function weekdayAndDate(iso: IsoDate): string {
  const [y, m, d] = iso.split("-").map(Number);
  const weekday = new Intl.DateTimeFormat("es-CO", { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${formatShortDate(iso)}`;
}

/** "jueves 17 dic": the same, with the weekday in lower case to sit inside a sentence. */
export function weekdayAndDateLower(iso: IsoDate): string {
  const text = weekdayAndDate(iso);
  return `${text.charAt(0).toLowerCase()}${text.slice(1)}`;
}

/** "17:00" -> "5:00 p. m."; "12:00" -> "12:00 p. m."; "00:30" -> "12:30 a. m.". */
export function formatTime12h(time: string): string {
  const [h, m] = time.split(":").map(Number);
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, "0")} ${h < 12 ? "a. m." : "p. m."}`;
}

/** What the next working day is called from `today`: "mañana", or "el lunes" when a Sunday sits between. */
function nextDayName(today: IsoDate): string {
  const next = nextWorkingDay(today);
  return daysBetween(today, next) === 1 ? "mañana" : `el ${weekdayAndDateLower(next).split(" ")[0]}`;
}

/** "Para mañana (viernes 18 dic)" / "Para el lunes 21 dic": the block of the next working day's jornada. */
export function nextBlockLabel(today: IsoDate): string {
  const next = nextWorkingDay(today);
  return daysBetween(today, next) === 1 ? `Para mañana (${weekdayAndDateLower(next)})` : `Para el ${weekdayAndDateLower(next)}`;
}

/** "Para hoy (jueves 17 dic)". */
export function todayBlockLabel(today: IsoDate): string {
  return `Para hoy (${weekdayAndDateLower(today)})`;
}

/** "Hoy, jueves 17 dic, se reciben pedidos:". */
export function receptionTitle(today: IsoDate): string {
  return `Hoy, ${weekdayAndDateLower(today)}, se reciben pedidos:`;
}

/**
 * The live "Resumen" of the schedule form, spoken from today: the hours the next working day can be asked for
 * and, unless `day` is null (Sunday) or off, the hours for today itself.
 */
export function receptionSummaryText(input: {
  today: IsoDate;
  nextEarly: { opens: string; closes: string };
  day: { enabled: boolean; opens: string; closes: string } | null;
}): string {
  const head = `Hoy de ${formatTime12h(input.nextEarly.opens)} a ${formatTime12h(input.nextEarly.closes)} pueden pedir carro para ${nextDayName(input.today)}`;
  if (input.day === null) return `${head}.`;
  if (!input.day.enabled) return `${head}. Para hoy mismo no se reciben pedidos.`;
  return `${head}, y de ${formatTime12h(input.day.opens)} a ${formatTime12h(input.day.closes)} para hoy mismo.`;
}

/** The option of the "¿Para cuándo?" selector: always the weekday and date ("Viernes 18 dic"), never "hoy" or "mañana". */
export function enturnOptionLabel(option: { date: IsoDate; kind: "next" | "today" | "other"; origin: WindowOrigin }): string {
  return weekdayAndDate(option.date);
}

/** The strip under the bar: how many requests the next day already has from the day before. */
export function tomorrowStripText(next: { date: IsoDate; count: number }, today: IsoDate): string {
  const name = daysBetween(today, next.date) === 1 ? "Mañana" : weekdayAndDate(next.date);
  if (next.count === 0) return `${name}: sin pedidos aún`;
  return `${name}: ${next.count} ${next.count === 1 ? "pedido hecho" : "pedidos hechos"} el día antes`;
}

/** One window of the reception schedule as a line from today's side; null for a window that already passed. */
function receptionLine(name: string, window: { opensAt: Date; closesAt: Date }, now: Date): string | null {
  const status = windowStatus(window, now);
  if (status === "open") return `${name}: hasta las ${formatTime12h(formatBogotaTime(window.closesAt))}`;
  if (status === "pending") return `${name}: abre a las ${formatTime12h(formatBogotaTime(window.opensAt))}`;
  return null;
}

/**
 * The status block of the admin bar, spoken from today: what is received now. Only two windows run today: the
 * early window of the next working day's jornada ("Para mañana") and today's same-day window ("Para hoy").
 * A window that already passed shows no line; a same-day window that is switched off says so.
 */
export function receptionSummary(input: {
  today: IsoDate;
  todayDay: JornadaWindows | null;
  nextDay: JornadaWindows | null;
  now: Date;
}): { tone: JornadaTone; title: string; detail: string; lines: string[] } {
  const { todayDay, nextDay, now } = input;
  if (!todayDay && !nextDay) return { tone: "none", title: "Sin horario", detail: "Hoy · sin horario de pedidos", lines: [] };
  // Only a window that runs today counts: on a Sunday Monday's early window is Saturday's.
  const nextWindow = nextDay && earlyWindowRunsToday(input.today) ? earlyWindowOf(nextDay) : null;
  const dayWindow = todayDay ? dayWindowOf(todayDay) : null;
  const statuses = [nextWindow, dayWindow].flatMap((w) => (w ? [windowStatus(w, now)] : []));
  const tone: WindowStatus = statuses.includes("open") ? "open" : statuses.includes("pending") ? "pending" : "closed";
  const title = tone === "open" ? "Recibiendo pedidos" : tone === "pending" ? "Aún no abre" : "No se reciben pedidos";
  const nextName = `Para ${nextDayName(input.today)}`;
  const lines = [
    nextWindow ? receptionLine(nextName, nextWindow, now) : null,
    todayDay ? (dayWindow ? receptionLine("Para hoy", dayWindow, now) : "Para hoy: no se reciben") : null,
  ].filter((line): line is string => line !== null);
  return { tone, title, detail: "Hoy", lines };
}

/** Tons typed in the weight filter ("4,5" or "4.5"); null when empty, not a number or negative. */
export function parseTonsBound(raw: string): number | null {
  const text = raw.trim().replace(",", ".");
  if (text === "") return null;
  const value = Number(text);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

export interface WeightBounds {
  min: number | null;
  max: number | null;
}

/** The requests whose weight is within the bounds (both included); a request without weight only passes with no bounds. */
export function filterByWeight<T extends { weightTons: number | null }>(turns: readonly T[], { min, max }: WeightBounds): T[] {
  if (min === null && max === null) return [...turns];
  return turns.filter((t) => t.weightTons !== null && (min === null || t.weightTons >= min) && (max === null || t.weightTons <= max));
}
