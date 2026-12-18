/**
 * Rules of the enturnamientos: a turn is a REQUEST (remission, address, weight, needed hour) that an admin
 * later assigns a vehicle. Who may create, edit, cancel or see the file of one and when the window allows it.
 * Pure; the commands apply them and the UI uses the same functions.
 */
import { todayInBogota, type IsoDate } from "@/modules/shared/domain/dates";
import { isFreeBookingDate } from "./turn-calendar";
import { TurnError } from "./turn-error";
import { isClosedStatus, type TurnStatus } from "./turn-status";

export { TurnError };

/** The session user as the rules see them: the two flags, never the role. */
export interface TurnActor {
  userId: string;
  /** Administers the turns: everything an enturnadora does, plus jornadas, assigning vehicles, and the trip steps. */
  canAdmin: boolean;
  /** Creates requests while the window is open. */
  canEnturn: boolean;
  /** Every stop of her requests must pick a client and finca of the catalog. */
  requiresClientLocation: boolean;
  /** Every stop of her requests must pick a company point. */
  requiresCompanyPoint: boolean;
}

export interface TurnWindow {
  opensAt: Date;
  closesAt: Date;
}

export type WindowStatus = "pending" | "open" | "closed";

/** Before `opensAt` the window is pending, from it up to `closesAt` (exclusive) open, from then closed. */
export function windowStatus(day: TurnWindow, now: Date): WindowStatus {
  if (now < day.opensAt) return "pending";
  if (now < day.closesAt) return "open";
  return "closed";
}

/** Create and edit jornadas, assign vehicles, mark Salió / Llegó / No cumplido: admins only. */
export function canManageTurns(actor: TurnActor): boolean {
  return actor.canAdmin;
}

/** Which window a request was made in: the day before the jornada ("anticipada") or on its own day ("del_dia"). */
export type WindowOrigin = "anticipada" | "del_dia";

/**
 * The two windows of a jornada: "anticipada" (on the previous working day) and "del día" (its own date, switched
 * on or off). `opensAt` / `closesAt` are the same-day window, as they always were.
 */
export interface JornadaWindows extends TurnWindow {
  earlyOpensAt: Date;
  earlyClosesAt: Date;
  /** When off, the same-day hours are ignored: that window never opens. */
  dayWindowEnabled: boolean;
}

/** A jornada with the date it belongs to: the rules of a request depend on how far that date is from today. */
export interface DatedJornada extends JornadaWindows {
  date: IsoDate;
}

/** The early window of a jornada. */
export function earlyWindowOf(w: JornadaWindows): TurnWindow {
  return { opensAt: w.earlyOpensAt, closesAt: w.earlyClosesAt };
}

/** The same-day window of a jornada; null when it is switched off. */
export function dayWindowOf(w: JornadaWindows): TurnWindow | null {
  return w.dayWindowEnabled ? { opensAt: w.opensAt, closesAt: w.closesAt } : null;
}

/** The window that is open now (the early one first when both are), or null when none is. */
export function openWindowOrigin(w: JornadaWindows, now: Date): WindowOrigin | null {
  if (windowStatus(earlyWindowOf(w), now) === "open") return "anticipada";
  const day = dayWindowOf(w);
  if (day && windowStatus(day, now) === "open") return "del_dia";
  return null;
}

/** The jornada as a whole: open when any window is, pending while an enabled one is still to open, else closed. */
export function jornadaStatus(w: JornadaWindows, now: Date): WindowStatus {
  const day = dayWindowOf(w);
  const statuses = [windowStatus(earlyWindowOf(w), now), ...(day ? [windowStatus(day, now)] : [])];
  if (statuses.includes("open")) return "open";
  if (statuses.includes("pending")) return "pending";
  return "closed";
}

/** An admin always; an enturnadora only while a window of the jornada is open. */
export function canCreateTurn(actor: TurnActor, day: JornadaWindows, now: Date): boolean {
  if (actor.canAdmin) return true;
  return actor.canEnturn && openWindowOrigin(day, now) !== null;
}

/**
 * The origin to store on a new request, or null when the actor may not create one now. A date after the next
 * working day (up to 30 days ahead) is booked freely, at any hour, by anyone who may enturn: "anticipada". Otherwise
 * an enturnadora: the window that is open. An admin: "anticipada" when it is still before the jornada's date in
 * Bogotá, "del_dia" from then on.
 */
export function creationOrigin(actor: TurnActor, day: JornadaWindows, date: IsoDate, now: Date): WindowOrigin | null {
  if ((actor.canAdmin || actor.canEnturn) && isFreeBookingDate(date, todayInBogota(now))) return "anticipada";
  if (!canCreateTurn(actor, day, now)) return null;
  if (actor.canAdmin) return todayInBogota(now) < date ? "anticipada" : "del_dia";
  return openWindowOrigin(day, now);
}

/** "Dejar de recibir pedidos ahora", early side: the jornada with its early window closing at `now`; null when that window is not open. */
export function closeEarlyWindowNow(w: JornadaWindows, now: Date): JornadaWindows | null {
  return windowStatus(earlyWindowOf(w), now) === "open" ? { ...w, earlyClosesAt: now } : null;
}

/** The same, for the same-day window: null when it is not open or switched off. */
export function closeDayWindowNow(w: JornadaWindows, now: Date): JornadaWindows | null {
  const window = dayWindowOf(w);
  return window && windowStatus(window, now) === "open" ? { ...w, closesAt: now } : null;
}

interface Authored {
  createdBy: string | null;
  status: TurnStatus;
}

/**
 * An enturnadora only her own request, still pendiente, while any window of the jornada is open, or at any hour
 * while its date is after the next working day (booked freely).
 */
function isOwnOpenPending(actor: TurnActor, turn: Authored, day: DatedJornada, now: Date): boolean {
  if (!actor.canEnturn || turn.createdBy !== actor.userId || turn.status !== "pendiente") return false;
  return isFreeBookingDate(day.date, todayInBogota(now)) || openWindowOrigin(day, now) !== null;
}

/** An admin a pendiente or asignado request at any time; an enturnadora her own pendiente one while open. */
export function canCancelTurn(actor: TurnActor, turn: Authored, day: DatedJornada, now: Date): boolean {
  if (actor.canAdmin) return turn.status === "pendiente" || turn.status === "asignado";
  return isOwnOpenPending(actor, turn, day, now);
}

/** An admin any request that is not finished; an enturnadora her own pendiente one while open. */
export function canEditTurn(actor: TurnActor, turn: Authored, day: DatedJornada, now: Date): boolean {
  if (actor.canAdmin) return !isClosedStatus(turn.status);
  return isOwnOpenPending(actor, turn, day, now);
}

/** Hard delete leaves no trace, so only an admin may do it (any turn, any time). */
export function canDeleteTurn(actor: TurnActor): boolean {
  return actor.canAdmin;
}

/** The remission file: its uploader and the admins. */
export function canViewTurnFile(actor: TurnActor, turn: { createdBy: string | null }): boolean {
  if (actor.canAdmin) return true;
  return actor.canEnturn && turn.createdBy !== null && turn.createdBy === actor.userId;
}

/** The message of a bad window, or null when it is fine. */
export function validateWindow(opensAt: Date, closesAt: Date): string | null {
  if (Number.isNaN(opensAt.getTime()) || Number.isNaN(closesAt.getTime())) return "Las horas del horario no son válidas.";
  if (opensAt >= closesAt) return "La hora de apertura debe ser anterior a la de cierre.";
  return null;
}

/** Only vehicles in service ("ACTIVE") can be assigned. */
export function assertVehicleAssignable(status: string): void {
  if (status !== "ACTIVE") throw new TurnError("Solo se pueden asignar vehículos activos.");
}
