import { describe, expect, it, vi } from "vitest";
import type { TurnDayRow, TurnRow } from "../domain/turn-board";
import type { TurnActor } from "../domain/turn-rules";
import { searchTurnBoard, type TurnSearchPorts } from "./turn-search";

const day = (id: number, date: string): TurnDayRow => ({
  id,
  date,
  opensAt: new Date(`${date}T12:00:00Z`),
  closesAt: new Date(`${date}T22:00:00Z`),
  earlyOpensAt: new Date(`${date}T00:00:00Z`),
  earlyClosesAt: new Date(`${date}T01:00:00Z`),
  dayWindowEnabled: true,
});

const row = (id: number, over: Partial<TurnRow> = {}): TurnRow => ({
  id,
  status: "pendiente",
  vehicleId: null,
  plate: null,
  product: null,
  remissionNumber: "CEM-320",
  destination: "Tunja",
  weightTons: 4,
  stops: [],
  creatorRequiresClientLocation: false,
  creatorRequiresCompanyPoint: false,
  neededAt: null,
  departedAt: null,
  arrivedAt: null,
  estimatedDurationMinutes: null,
  notFulfilledReason: null,
  notes: null,
  hasFile: false,
  origin: "del_dia",
  createdBy: "e1",
  createdByName: "Ana",
  createdAt: new Date("2026-12-01T12:00:00Z"),
  ...over,
});

const admin: TurnActor = { userId: "admin", canAdmin: true, canEnturn: false, requiresClientLocation: false, requiresCompanyPoint: false };
const enturner: TurnActor = { ...admin, userId: "e1", canAdmin: false, canEnturn: true };

function fakePorts(found: Array<{ id: number; turnDayId: number }>, rows: Map<number, TurnRow[]>) {
  return {
    searchTurnIds: vi.fn<TurnSearchPorts["searchTurnIds"]>(async (_search, limit) => found.slice(0, limit)),
    loadDaysByIds: vi.fn<TurnSearchPorts["loadDaysByIds"]>(async (ids) => [day(1, "2026-12-01"), day(2, "2026-12-02")].filter((d) => ids.includes(d.id))),
    loadTurnRowsByDay: vi.fn<TurnSearchPorts["loadTurnRowsByDay"]>(async () => rows),
    listPlatesWithTurns: vi.fn<TurnSearchPorts["listPlatesWithTurns"]>(async () => ["AAA111", "BBB222"]),
  };
}

const search = (ports: TurnSearchPorts, actor: TurnActor, params: { buscar?: string; placa?: string }) =>
  searchTurnBoard(ports, { actor, params, now: new Date("2026-12-02T15:00:00Z"), history: [] });

describe("searchTurnBoard", () => {
  it("never queries for whoever does not administer the turns", async () => {
    const ports = fakePorts([{ id: 1, turnDayId: 1 }], new Map([[1, [row(1)]]]));
    expect(await search(ports, enturner, { buscar: "cem320" })).toBeNull();
    expect(ports.searchTurnIds).not.toHaveBeenCalled();
    expect(ports.listPlatesWithTurns).not.toHaveBeenCalled();
  });

  it("does not query without a long enough term", async () => {
    const ports = fakePorts([], new Map());
    expect(await search(ports, admin, { buscar: "c" })).toBeNull();
    expect(ports.searchTurnIds).not.toHaveBeenCalled();
  });

  it("returns the matches in the order found, each with the date and permissions of its own jornada", async () => {
    const ports = fakePorts(
      [{ id: 3, turnDayId: 2 }, { id: 1, turnDayId: 1 }],
      new Map([[1, [row(1, { status: "cancelado" }), row(2)]], [2, [row(3)]]]),
    );
    const result = await search(ports, admin, { buscar: "cem320", placa: "AAA111" });
    expect(ports.searchTurnIds).toHaveBeenCalledWith({ term: "cem320", plate: "AAA111" }, 51);
    expect(ports.loadTurnRowsByDay).toHaveBeenCalledWith([2, 1], { includeCancelled: true });
    expect(result?.turns.map((t) => [t.id, t.date, t.canAssign])).toEqual([
      [3, "2026-12-02", true],
      [1, "2026-12-01", false],
    ]);
    expect(result).toMatchObject({ query: "cem320", plate: "AAA111", hasMore: false, plates: ["AAA111", "BBB222"] });
  });

  it("gives the panel every request of the result jornadas, not only the matches", async () => {
    const ports = fakePorts([{ id: 1, turnDayId: 1 }], new Map([[1, [row(1), row(2)]]]));
    const result = await search(ports, admin, { buscar: "cem320" });
    expect(result?.turns.map((t) => t.id)).toEqual([1]);
    expect(result?.jornadaTurns.map((t) => t.id)).toEqual([1, 2]);
  });

  it("keeps 50 and says when there are more", async () => {
    const found = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, turnDayId: 1 }));
    const ports = fakePorts(found, new Map([[1, found.map((f) => row(f.id))]]));
    const result = await search(ports, admin, { buscar: "cem320" });
    expect(result?.turns).toHaveLength(50);
    expect(result?.hasMore).toBe(true);
  });
});
