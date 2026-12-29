/** What the enturnamientos screen shows for one date, with every permission already decided by the rules. */
import type { IsoDate } from "@/modules/shared/domain/dates";
import { estimateDurationMinutes, type TripRecord } from "./duration-estimate";
import type { StopRow } from "./turn-stops";
import {
  canCancelTurn,
  canCreateTurn,
  canDeleteTurn,
  canEditTurn,
  canManageTurns,
  canViewTurnFile,
  jornadaStatus,
  type JornadaWindows,
  type TurnActor,
  type WindowOrigin,
  type WindowStatus,
} from "./turn-rules";
import { isBusyStatus, type TurnStatus } from "./turn-status";

/** A jornada: its date and its two windows (anticipada and del día). */
export interface TurnDayRow extends JornadaWindows {
  id: number;
  date: IsoDate;
}

/** A request of the jornada that was not cancelled; without a vehicle it is still pendiente. */
export interface TurnRow {
  id: number;
  status: TurnStatus;
  vehicleId: number | null;
  plate: string | null;
  /** Old requests only: the free-text product the form used to ask for. */
  product: string | null;
  /** The remission number of the first active stop ("CEM-320"); null when it has none. */
  remissionNumber: string | null;
  /** The place of the first active stop ("Lugar"): its finca address or typed address. */
  destination: string;
  /** The total tons of the active stops; null on old requests. */
  weightTons: number | null;
  /** The stops in order (active first, then cancelled), each with its remission, place and weight. */
  stops: StopRow[];
  /** The creator must link every stop to a finca of the clients catalog. */
  creatorRequiresClientLocation: boolean;
  /** The creator must link every stop to a company point. */
  creatorRequiresCompanyPoint: boolean;
  /** Null when the request has no hour. */
  neededAt: Date | null;
  departedAt: Date | null;
  arrivedAt: Date | null;
  /** How long the trip was expected to take when the vehicle was assigned. */
  estimatedDurationMinutes: number | null;
  notFulfilledReason: string | null;
  /** Optional free-text note ("Observación"), visible to everyone. */
  notes: string | null;
  /** Some active stop has a remission file. */
  hasFile: boolean;
  /** The window the request was made in. */
  origin: WindowOrigin;
  createdBy: string | null;
  createdByName: string | null;
  createdAt: Date;
}

export interface TurnView extends TurnRow {
  /** The date of the request's jornada: the table spans several days. */
  date: IsoDate;
  canEdit: boolean;
  /** Only the admin moves a request to another date; an enturnadora keeps the date as is. */
  canChangeDate: boolean;
  canCancel: boolean;
  canDelete: boolean;
  canAssign: boolean;
  /** Salió, Llegó, No cumplido: the admin's trip steps. */
  canDepart: boolean;
  canArrive: boolean;
  /** Admin only: take back Salió (en camino) or Llegó (cumplido). */
  canUndoDepart: boolean;
  canUndoArrive: boolean;
  canMarkNotFulfilled: boolean;
  canViewFile: boolean;
  /** Created by the actor: the enturner sees her own rows marked. */
  isOwn: boolean;
  /** The usual minutes of a trip to this address, to start the assignment from. */
  suggestedDurationMinutes: number;
}

export interface TurnBoard {
  day: TurnDayRow | null;
  /** The jornada as a whole (open while any window is); null when there is no jornada. */
  status: WindowStatus | null;
  turns: TurnView[];
  /** May create a request now. */
  canEnturn: boolean;
  /** Why not, for the screen; null when allowed. */
  enturnBlockedReason: string | null;
  /** Edits the window and assigns vehicles. */
  canManage: boolean;
  /** Admin looking at a date with no jornada. */
  canCreateDay: boolean;
}

export function buildTurnBoard(input: {
  actor: TurnActor;
  day: TurnDayRow | null;
  turns: readonly TurnRow[];
  now: Date;
  /** Fulfilled trips, for the duration estimates. */
  history: readonly TripRecord[];
}): TurnBoard {
  const { actor, day, now, history } = input;
  const canManage = canManageTurns(actor);
  // Requests with an hour first, by hour; those without one after them. Ties: creation, then id.
  const hourOrder = (a: TurnRow, b: TurnRow) =>
    a.neededAt === null || b.neededAt === null
      ? Number(a.neededAt === null) - Number(b.neededAt === null)
      : a.neededAt.getTime() - b.neededAt.getTime();
  const ordered = [...input.turns].sort((a, b) => hourOrder(a, b) || a.createdAt.getTime() - b.createdAt.getTime() || a.id - b.id);
  const status = day ? jornadaStatus(day, now) : null;
  const canEnturn = day !== null && canCreateTurn(actor, day, now);

  let enturnBlockedReason: string | null = null;
  if (!canEnturn) {
    if (!day) enturnBlockedReason = "No hay horario de pedidos para esta fecha.";
    else if (status === "pending") enturnBlockedReason = "Aún no se reciben pedidos: no se puede solicitar todavía.";
    else enturnBlockedReason = "Ya no se reciben pedidos: no se puede solicitar.";
  }

  const turns = ordered.map(
    (turn): TurnView => ({
      ...turn,
      // A request only exists inside a jornada, so `day` is set whenever there are turns.
      date: day?.date ?? "",
      canEdit: day !== null && canEditTurn(actor, turn, day, now),
      canChangeDate: day !== null && canManage && canEditTurn(actor, turn, day, now),
      canCancel: day !== null && canCancelTurn(actor, turn, day, now),
      // Only the search lists cancelled requests, and the commands do not find them.
      canDelete: canDeleteTurn(actor) && turn.status !== "cancelado",
      canAssign: canManage && (turn.status === "pendiente" || turn.status === "asignado"),
      canDepart: canManage && turn.status === "asignado",
      canArrive: canManage && isBusyStatus(turn.status),
      canUndoDepart: canManage && turn.status === "en_camino",
      canUndoArrive: canManage && turn.status === "cumplido",
      canMarkNotFulfilled: canManage && isBusyStatus(turn.status),
      canViewFile: turn.hasFile && canViewTurnFile(actor, turn),
      isOwn: turn.createdBy !== null && turn.createdBy === actor.userId,
      suggestedDurationMinutes: estimateDurationMinutes(turn.destination, history),
    }),
  );

  return { day, status, turns, canEnturn, enturnBlockedReason, canManage, canCreateDay: day === null && canManage };
}
