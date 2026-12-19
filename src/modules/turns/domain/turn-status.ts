/**
 * The life of a turn request as an explicit state machine:
 *
 *   pendiente -> asignado -> en_camino -> cumplido
 *   asignado | en_camino -> no_cumplido (with a reason)
 *   pendiente | asignado -> cancelado
 *   asignado -> pendiente (the vehicle is taken back)
 *   en_camino -> asignado (undo Salió); cumplido -> en_camino, or asignado without a departure (undo Llegó)
 *
 * Pure: `applyTurnEvent` returns what changes or refuses with a message meant for the user.
 */
import { TurnError } from "./turn-error";

export const TURN_STATUSES = ["pendiente", "asignado", "en_camino", "cumplido", "no_cumplido", "cancelado"] as const;
export type TurnStatus = (typeof TURN_STATUSES)[number];

export const STATUS_LABELS: Record<TurnStatus, string> = {
  pendiente: "Pendiente",
  asignado: "Asignado",
  en_camino: "En camino",
  cumplido: "Cumplido",
  no_cumplido: "No cumplido",
  cancelado: "Cancelado",
};

export const NOT_FULFILLED_REASON_MAX = 200;

/** The request holds a vehicle: it is asignado or already on the road. Finished requests free it. */
export function isBusyStatus(status: TurnStatus): boolean {
  return status === "asignado" || status === "en_camino";
}

/** The request will not happen: its remission number may be used again. */
export function isInactiveStatus(status: TurnStatus): boolean {
  return status === "no_cumplido" || status === "cancelado";
}

/** A finished request: nothing changes on it any more. */
export function isClosedStatus(status: TurnStatus): boolean {
  return status === "cumplido" || isInactiveStatus(status);
}

export type TurnEvent =
  | { type: "assign"; vehicleId: number | null }
  | { type: "depart" }
  | { type: "arrive" }
  | { type: "undoDepart" }
  | { type: "undoArrive" }
  | { type: "notFulfilled"; reason: string }
  | { type: "cancel" };

export interface TurnState {
  status: TurnStatus;
  vehicleId: number | null;
  /** Null when the request has no hour. */
  neededAt: Date | null;
  departedAt: Date | null;
  arrivedAt: Date | null;
}

export interface TurnTransition {
  status: TurnStatus;
  vehicleId: number | null;
  departedAt: Date | null;
  arrivedAt: Date | null;
  notFulfilledReason: string | null;
}

function refuse(message: string): never {
  throw new TurnError(message);
}

/** The new state after `event` happened at `now`, or a TurnError when the request cannot take it. */
export function applyTurnEvent(state: TurnState, event: TurnEvent, now: Date): TurnTransition {
  const keep: TurnTransition = {
    status: state.status,
    vehicleId: state.vehicleId,
    departedAt: state.departedAt,
    arrivedAt: state.arrivedAt,
    notFulfilledReason: null,
  };

  switch (event.type) {
    case "assign": {
      if (event.vehicleId === null) {
        if (state.status !== "asignado") refuse("Solo se puede quitar el vehículo de una solicitud asignada que no ha salido.");
        return { ...keep, status: "pendiente", vehicleId: null };
      }
      if (state.status !== "pendiente" && state.status !== "asignado") refuse("Esta solicitud ya salió o terminó: no se puede cambiar el vehículo.");
      return { ...keep, status: "asignado", vehicleId: event.vehicleId };
    }
    case "depart": {
      if (state.status !== "asignado") refuse("Solo una solicitud asignada puede salir.");
      return { ...keep, status: "en_camino", departedAt: now };
    }
    case "arrive": {
      if (state.status === "en_camino") return { ...keep, status: "cumplido", arrivedAt: now };
      if (state.status === "asignado") {
        // Llegó without Salió: it left at the needed hour, never later than it arrived. With no hour
        // there is no departure to claim: it stays null (the trip is then out of the duration history).
        const departedAt = state.neededAt === null ? null : state.neededAt < now ? state.neededAt : now;
        return { ...keep, status: "cumplido", departedAt, arrivedAt: now };
      }
      return refuse("Solo una solicitud asignada o en camino puede marcarse como llegada.");
    }
    case "undoDepart": {
      if (state.status !== "en_camino") refuse("Solo se puede deshacer la salida de una solicitud en camino.");
      return { ...keep, status: "asignado", departedAt: null };
    }
    case "undoArrive": {
      if (state.status !== "cumplido") refuse("Solo se puede deshacer la llegada de una solicitud cumplida.");
      // Back on the road when it has a departure; a trip that never had one goes back to asignado.
      return { ...keep, status: state.departedAt === null ? "asignado" : "en_camino", arrivedAt: null };
    }
    case "notFulfilled": {
      if (!isBusyStatus(state.status)) refuse("Solo una solicitud asignada o en camino puede marcarse como no cumplida.");
      const reason = event.reason.trim();
      if (reason === "" || reason.length > NOT_FULFILLED_REASON_MAX) {
        refuse(`Escribe el motivo (máximo ${NOT_FULFILLED_REASON_MAX} caracteres).`);
      }
      return { ...keep, status: "no_cumplido", notFulfilledReason: reason };
    }
    case "cancel": {
      if (state.status !== "pendiente" && state.status !== "asignado") refuse("Solo se puede cancelar una solicitud pendiente o asignada.");
      return { ...keep, status: "cancelado" };
    }
  }
}
