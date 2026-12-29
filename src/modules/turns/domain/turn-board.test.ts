import { describe, expect, it } from "vitest";
import { buildTurnBoard, type TurnDayRow, type TurnRow } from "./turn-board";
import type { TurnActor } from "./turn-rules";
import type { TurnStatus } from "./turn-status";

const day: TurnDayRow = {
  id: 1,
  date: "2026-11-27",
  opensAt: new Date("2026-11-27T12:00:00Z"),
  closesAt: new Date("2026-11-27T22:00:00Z"),
  dayWindowEnabled: true,
  earlyOpensAt: new Date("2026-11-26T12:00:00Z"),
  earlyClosesAt: new Date("2026-11-26T22:00:00Z"),
};
const EARLY_OPEN = new Date("2026-11-26T15:00:00Z");
const OPEN = new Date("2026-11-27T15:00:00Z");
const CLOSED = new Date("2026-11-27T23:00:00Z");

const turn = (id: number, createdBy: string, over: Partial<TurnRow> = {}): TurnRow => ({
  id,
  status: "pendiente",
  vehicleId: null,
  plate: null,
  product: null,
  remissionNumber: "CEM-320",
  destination: "Finca",
  weightTons: 4.2,
  stops: [],
  creatorRequiresClientLocation: false,
  creatorRequiresCompanyPoint: false,
  neededAt: new Date("2026-11-27T13:00:00Z"),
  departedAt: null,
  arrivedAt: null,
  estimatedDurationMinutes: null,
  notFulfilledReason: null,
  notes: null,
  hasFile: true,
  origin: "del_dia",
  createdBy,
  createdByName: createdBy,
  createdAt: new Date("2026-11-27T12:30:00Z"),
  ...over,
});

const assigned = (id: number, createdBy: string, status: TurnStatus = "asignado", over: Partial<TurnRow> = {}) =>
  turn(id, createdBy, { status, vehicleId: 9, plate: "AAA111", ...over });

const admin: TurnActor = { userId: "admin", canAdmin: true, canEnturn: false, requiresClientLocation: false, requiresCompanyPoint: false };
const enturner: TurnActor = { userId: "e1", canAdmin: false, canEnturn: true, requiresClientLocation: false, requiresCompanyPoint: false };

const board = (actor: TurnActor, turns: TurnRow[], now = OPEN, history: Parameters<typeof buildTurnBoard>[0]["history"] = []) =>
  buildTurnBoard({ actor, day, turns, now, history });

describe("buildTurnBoard", () => {
  it("is open and lets an enturner work on her own request while only the early window is open", () => {
    const b = board(enturner, [turn(1, "e1", { origin: "anticipada" })], EARLY_OPEN);
    expect(b.status).toBe("open");
    expect(b.canEnturn).toBe(true);
    expect(b.turns[0]).toMatchObject({ origin: "anticipada", canEdit: true, canCancel: true });
  });

  it("is closed for an enturner once the early window is over and the same-day one is switched off", () => {
    const b = buildTurnBoard({ actor: enturner, day: { ...day, dayWindowEnabled: false }, turns: [turn(1, "e1")], now: OPEN, history: [] });
    expect(b.status).toBe("closed");
    expect(b.canEnturn).toBe(false);
    expect(b.turns[0].canEdit).toBe(false);
  });

  it("offers no delete on a cancelled request (the search shows them; the commands do not find them)", () => {
    expect(board(admin, [turn(1, "e1", { status: "cancelado" })]).turns[0]).toMatchObject({ canDelete: false, canEdit: false, canAssign: false });
  });

  it("lets an enturner edit and cancel only her own pending requests while open", () => {
    const b = board(enturner, [turn(1, "e1"), turn(2, "e2"), assigned(3, "e1")]);
    expect(b.status).toBe("open");
    expect(b.canEnturn).toBe(true);
    expect(b.canManage).toBe(false);
    expect(b.turns.map((t) => t.canCancel)).toEqual([true, false, false]);
    expect(b.turns.map((t) => t.canEdit)).toEqual([true, false, false]);
    expect(b.turns.some((t) => t.canDelete || t.canAssign || t.canDepart || t.canArrive || t.canUndoDepart || t.canUndoArrive || t.canMarkNotFulfilled)).toBe(false);
  });

  it("locks an enturner out once closed but keeps the list visible", () => {
    const b = board(enturner, [turn(1, "e1")], CLOSED);
    expect(b.status).toBe("closed");
    expect(b.canEnturn).toBe(false);
    expect(b.turns).toHaveLength(1);
    expect(b.turns[0].canCancel).toBe(false);
    expect(b.turns[0].canEdit).toBe(false);
  });

  it("gives an admin everything on an open request, also when closed", () => {
    const b = board(admin, [turn(1, "e1"), assigned(2, "e2")], CLOSED);
    expect(b.canEnturn).toBe(true);
    expect(b.canManage).toBe(true);
    expect(b.turns.every((t) => t.canCancel && t.canEdit && t.canDelete && t.canAssign)).toBe(true);
  });

  it("offers the trip steps to the admin by status", () => {
    const b = board(admin, [
      turn(1, "a"),
      assigned(2, "a", "asignado"),
      assigned(3, "a", "en_camino", { departedAt: OPEN }),
      assigned(4, "a", "cumplido"),
      assigned(5, "a", "no_cumplido"),
    ]);
    const flags = (key: "canAssign" | "canDepart" | "canArrive" | "canMarkNotFulfilled") => b.turns.map((t) => t[key]);
    expect(flags("canAssign")).toEqual([true, true, false, false, false]);
    expect(flags("canDepart")).toEqual([false, true, false, false, false]);
    expect(flags("canArrive")).toEqual([false, true, true, false, false]);
    expect(flags("canMarkNotFulfilled")).toEqual([false, true, true, false, false]);
    expect(b.turns.map((t) => t.canUndoDepart)).toEqual([false, false, true, false, false]);
    expect(b.turns.map((t) => t.canUndoArrive)).toEqual([false, false, false, true, false]);
    expect(b.turns.map((t) => t.canCancel)).toEqual([true, true, false, false, false]);
  });

  it("keeps the explicit status", () => {
    const b = board(admin, [turn(1, "e1"), assigned(2, "e1", "en_camino")]);
    expect(b.turns.map((t) => t.status)).toEqual(["pendiente", "en_camino"]);
  });

  it("shows the file only to an admin and to the uploader, and only when there is one", () => {
    const rows = [turn(1, "e1"), turn(2, "e2"), turn(3, "e1", { hasFile: false })];
    expect(board(enturner, rows).turns.map((t) => t.canViewFile)).toEqual([true, false, false]);
    expect(board(admin, rows).turns.map((t) => t.canViewFile)).toEqual([true, true, false]);
  });

  it("suggests a duration from the history of the same address", () => {
    const departedAt = new Date("2026-11-20T13:00:00Z");
    const history = [{ destination: "finca", status: "cumplido" as const, departedAt, arrivedAt: new Date(departedAt.getTime() + 45 * 60_000) }];
    const b = board(admin, [turn(1, "a"), turn(2, "a", { destination: "Otra parte" })], OPEN, history);
    expect(b.turns.map((t) => t.suggestedDurationMinutes)).toEqual([45, 120]);
  });

  it("orders by needed hour, then by creation", () => {
    const early = new Date("2026-11-27T12:00:00Z");
    const late = new Date("2026-11-27T18:00:00Z");
    const b = board(admin, [
      turn(1, "a", { neededAt: late }),
      turn(2, "a", { neededAt: early, createdAt: new Date("2026-11-27T12:40:00Z") }),
      turn(3, "a", { neededAt: early, createdAt: new Date("2026-11-27T12:10:00Z") }),
    ]);
    expect(b.turns.map((t) => t.id)).toEqual([3, 2, 1]);
  });

  it("puts the requests without an hour after those with one, by creation", () => {
    const b = board(admin, [
      turn(1, "a", { neededAt: null, createdAt: new Date("2026-11-27T12:50:00Z") }),
      turn(2, "a", { neededAt: new Date("2026-11-27T18:00:00Z") }),
      turn(3, "a", { neededAt: null, createdAt: new Date("2026-11-27T12:10:00Z") }),
    ]);
    expect(b.turns.map((t) => t.id)).toEqual([2, 3, 1]);
  });

  it("offers creating the jornada to an admin only when there is none", () => {
    expect(buildTurnBoard({ actor: admin, day: null, turns: [], now: OPEN, history: [] })).toMatchObject({ status: null, canCreateDay: true, canEnturn: false });
    expect(buildTurnBoard({ actor: enturner, day: null, turns: [], now: OPEN, history: [] }).canCreateDay).toBe(false);
    expect(board(admin, []).canCreateDay).toBe(false);
  });

  it("explains why an enturner cannot enturn", () => {
    expect(board(enturner, []).enturnBlockedReason).toBeNull();
    expect(board(enturner, [], CLOSED).enturnBlockedReason).toMatch(/Ya no se reciben/);
    expect(board(enturner, [], new Date("2026-11-27T10:00:00Z")).enturnBlockedReason).toMatch(/Aún no se reciben/);
    expect(buildTurnBoard({ actor: enturner, day: null, turns: [], now: OPEN, history: [] }).enturnBlockedReason).toMatch(/No hay horario de pedidos/);
  });

  it("marks the requests the actor created as her own", () => {
    const b = board(enturner, [turn(1, "e1"), turn(2, "e2"), turn(3, "e1", { createdBy: null })]);
    expect(b.turns.map((t) => t.isOwn)).toEqual([true, false, false]);
  });

  it("never marks a request as own when the creator is unknown", () => {
    const b = board({ ...enturner, userId: "" }, [turn(1, "e1", { createdBy: null })]);
    expect(b.turns[0].isOwn).toBe(false);
  });
});

describe("buildTurnBoard date", () => {
  it("stamps every request with the date of its jornada", () => {
    expect(board(admin, [turn(1, "e1")]).turns[0].date).toBe("2026-11-27");
  });
});
