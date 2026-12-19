import { describe, expect, it } from "vitest";
import { TurnError } from "./turn-rules";
import {
  applyTurnEvent,
  isBusyStatus,
  isInactiveStatus,
  TURN_STATUSES,
  type TurnEvent,
  type TurnState,
  type TurnStatus,
} from "./turn-status";

const NEEDED = new Date("2026-11-27T13:00:00Z");
const DEPARTED = new Date("2026-11-27T13:20:00Z");
const NOW = new Date("2026-11-27T16:00:00Z");

const state = (status: TurnStatus, over: Partial<TurnState> = {}): TurnState => ({
  status,
  vehicleId: status === "pendiente" || status === "cancelado" ? null : 5,
  neededAt: NEEDED,
  departedAt: status === "en_camino" || status === "cumplido" ? DEPARTED : null,
  arrivedAt: status === "cumplido" ? NOW : null,
  ...over,
});

const EVENTS: Record<string, TurnEvent> = {
  assign: { type: "assign", vehicleId: 9 },
  unassign: { type: "assign", vehicleId: null },
  depart: { type: "depart" },
  arrive: { type: "arrive" },
  undoDepart: { type: "undoDepart" },
  undoArrive: { type: "undoArrive" },
  notFulfilled: { type: "notFulfilled", reason: "El cliente no estaba" },
  cancel: { type: "cancel" },
};

/** Which events each status accepts: the whole machine in one table. */
const ALLOWED: Record<TurnStatus, string[]> = {
  pendiente: ["assign", "cancel"],
  asignado: ["assign", "unassign", "depart", "arrive", "notFulfilled", "cancel"],
  en_camino: ["arrive", "undoDepart", "notFulfilled"],
  cumplido: ["undoArrive"],
  no_cumplido: [],
  cancelado: [],
};

describe("applyTurnEvent: every status against every event", () => {
  for (const status of TURN_STATUSES) {
    for (const [name, event] of Object.entries(EVENTS)) {
      const allowed = ALLOWED[status].includes(name);
      it(`${status} + ${name} ${allowed ? "is accepted" : "is refused"}`, () => {
        const run = () => applyTurnEvent(state(status), event, NOW);
        if (allowed) expect(run).not.toThrow();
        else expect(run).toThrow(TurnError);
      });
    }
  }
});

describe("applyTurnEvent: results", () => {
  it("assigning a pendiente request makes it asignado with the vehicle", () => {
    expect(applyTurnEvent(state("pendiente"), EVENTS.assign, NOW)).toMatchObject({ status: "asignado", vehicleId: 9 });
  });
  it("changing the vehicle of an asignado request keeps it asignado", () => {
    expect(applyTurnEvent(state("asignado"), EVENTS.assign, NOW)).toMatchObject({ status: "asignado", vehicleId: 9 });
  });
  it("unassigning goes back to pendiente without a vehicle", () => {
    expect(applyTurnEvent(state("asignado"), EVENTS.unassign, NOW)).toMatchObject({ status: "pendiente", vehicleId: null });
  });
  it("departing sets departedAt to now", () => {
    expect(applyTurnEvent(state("asignado"), EVENTS.depart, NOW)).toMatchObject({ status: "en_camino", departedAt: NOW, vehicleId: 5 });
  });
  it("arriving after departing completes it and keeps departedAt", () => {
    expect(applyTurnEvent(state("en_camino"), EVENTS.arrive, NOW)).toMatchObject({ status: "cumplido", departedAt: DEPARTED, arrivedAt: NOW });
  });
  it("arriving without departing uses the needed hour as departure", () => {
    expect(applyTurnEvent(state("asignado"), EVENTS.arrive, NOW)).toMatchObject({ status: "cumplido", departedAt: NEEDED, arrivedAt: NOW });
  });
  it("never makes the departure later than the arrival", () => {
    const early = new Date("2026-11-27T12:00:00Z");
    expect(applyTurnEvent(state("asignado"), EVENTS.arrive, early)).toMatchObject({ departedAt: early, arrivedAt: early });
  });
  it("leaves departedAt empty when Llegó comes without Salió and the request has no hour", () => {
    expect(applyTurnEvent(state("asignado", { neededAt: null }), EVENTS.arrive, NOW)).toMatchObject({
      status: "cumplido",
      departedAt: null,
      arrivedAt: NOW,
    });
  });

  it("undoing the departure goes back to asignado, clears departedAt and keeps the vehicle", () => {
    expect(applyTurnEvent(state("en_camino"), EVENTS.undoDepart, NOW)).toMatchObject({ status: "asignado", departedAt: null, arrivedAt: null, vehicleId: 5 });
  });
  it("undoing the arrival goes back to en_camino, clears arrivedAt and keeps departedAt and the vehicle", () => {
    expect(applyTurnEvent(state("cumplido"), EVENTS.undoArrive, NOW)).toMatchObject({ status: "en_camino", departedAt: DEPARTED, arrivedAt: null, vehicleId: 5 });
  });
  it("undoing the arrival of a trip that never had a departure goes back to asignado", () => {
    expect(applyTurnEvent(state("cumplido", { departedAt: null }), EVENTS.undoArrive, NOW)).toMatchObject({ status: "asignado", departedAt: null, arrivedAt: null, vehicleId: 5 });
  });
  it("explains in Spanish why an undo is refused", () => {
    expect(() => applyTurnEvent(state("asignado"), EVENTS.undoDepart, NOW)).toThrow(/salida/i);
    expect(() => applyTurnEvent(state("en_camino"), EVENTS.undoArrive, NOW)).toThrow(/llegada/i);
  });

  it("keeps the vehicle on a finished request (the history) but it is no longer busy", () => {
    const done = applyTurnEvent(state("en_camino"), EVENTS.arrive, NOW);
    expect(done.vehicleId).toBe(5);
    expect(isBusyStatus(done.status)).toBe(false);
  });
  it("a not fulfilled request keeps a trimmed reason and the vehicle", () => {
    const result = applyTurnEvent(state("en_camino"), { type: "notFulfilled", reason: "  Se varó  " }, NOW);
    expect(result).toMatchObject({ status: "no_cumplido", notFulfilledReason: "Se varó", vehicleId: 5, departedAt: DEPARTED });
  });
  it("requires a short reason to mark it not fulfilled", () => {
    expect(() => applyTurnEvent(state("asignado"), { type: "notFulfilled", reason: "   " }, NOW)).toThrow(/motivo/i);
    expect(() => applyTurnEvent(state("asignado"), { type: "notFulfilled", reason: "x".repeat(201) }, NOW)).toThrow(/motivo/i);
  });
  it("cancelling a pendiente or asignado request cancels it", () => {
    expect(applyTurnEvent(state("pendiente"), EVENTS.cancel, NOW).status).toBe("cancelado");
    expect(applyTurnEvent(state("asignado"), EVENTS.cancel, NOW).status).toBe("cancelado");
  });
  it("does not mutate the state it receives", () => {
    const before = state("asignado");
    const copy = { ...before };
    applyTurnEvent(before, EVENTS.depart, NOW);
    expect(before).toEqual(copy);
  });
});

describe("status groups", () => {
  it("only asignado and en_camino occupy a vehicle", () => {
    expect(TURN_STATUSES.filter(isBusyStatus)).toEqual(["asignado", "en_camino"]);
  });
  it("cancelado and no_cumplido free the remission number", () => {
    expect(TURN_STATUSES.filter(isInactiveStatus)).toEqual(["no_cumplido", "cancelado"]);
  });
});
