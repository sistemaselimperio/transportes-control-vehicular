import { describe, expect, it } from "vitest";
import { assignmentWarnings, busyUntil, suggestVehicles, type SuggestionTurn, type SuggestionVehicle } from "./assignment-suggestions";

const at = (h: number, m = 0) => new Date(Date.UTC(2026, 10, 27, h, m));

const vehicle = (id: number, capacity: number | null, over: Partial<SuggestionVehicle> = {}): SuggestionVehicle => ({
  id,
  plate: `AAA${String(id).padStart(3, "0")}`,
  capacity,
  status: "ACTIVE",
  ...over,
});

const turn = (id: number, vehicleId: number | null, hour: number, over: Partial<SuggestionTurn> = {}): SuggestionTurn => ({
  id,
  vehicleId,
  status: "asignado",
  neededAt: at(hour),
  departedAt: null,
  estimatedDurationMinutes: 120,
  ...over,
});

const request = { id: 100, neededAt: at(12), weightTons: 10, durationMinutes: 120 };

const ids = (list: ReturnType<typeof suggestVehicles>) => list.map((s) => s.vehicleId);

describe("requests without an hour", () => {
  const noHour = { id: 100, neededAt: null, weightTons: 10, durationMinutes: 120 };

  it("never marks a vehicle busy, however loaded it is", () => {
    const vehicles = [vehicle(1, 20), vehicle(2, 20)];
    const turns = [turn(1, 1, 12)];
    const out = suggestVehicles({ request: noHour, vehicles, turns });
    expect(out.map((s) => s.busyUntil)).toEqual([null, null]);
    expect(busyUntil(1, noHour, turns)).toBeNull();
  });

  it("groups only by capacity fit", () => {
    const vehicles = [vehicle(1, 5), vehicle(2, 30), vehicle(3, 12)];
    const out = suggestVehicles({ request: noHour, vehicles, turns: [turn(1, 3, 12)] });
    expect(ids(out)).toEqual([3, 2, 1]);
    expect(out.map((s) => s.insufficientCapacity)).toEqual([false, false, true]);
  });

  it("ignores turns without an hour when the request has one", () => {
    const turns = [turn(1, 1, 12, { neededAt: null })];
    expect(busyUntil(1, request, turns)).toBeNull();
    expect(busyUntil(1, request, [turn(2, 1, 12, { neededAt: null, departedAt: at(12) })])).toEqual(at(14));
  });
});

describe("suggestVehicles: candidates", () => {
  it("offers only active vehicles with a known capacity", () => {
    const vehicles = [
      vehicle(1, 20),
      vehicle(2, null),
      vehicle(3, 20, { status: "IDLE" }),
      vehicle(4, 20, { status: "IN_WORKSHOP" }),
      vehicle(5, 20, { status: "SOLD" }),
    ];
    expect(ids(suggestVehicles({ request, vehicles, turns: [] }))).toEqual([1]);
  });
});

describe("suggestVehicles: order", () => {
  it("puts free vehicles that fit first, the smallest fitting capacity first", () => {
    const vehicles = [vehicle(1, 34), vehicle(2, 12), vehicle(3, 20)];
    expect(ids(suggestVehicles({ request, vehicles, turns: [] }))).toEqual([2, 3, 1]);
  });
  it("then busy vehicles that fit, then the ones that do not fit", () => {
    const vehicles = [vehicle(1, 5), vehicle(2, 20), vehicle(3, 30), vehicle(4, 8)];
    const turns = [turn(1, 3, 12)];
    // 2 free+fits, 3 busy+fits, then the small ones (4 and 1, ascending), free before busy would not matter here.
    expect(ids(suggestVehicles({ request, vehicles, turns }))).toEqual([2, 3, 1, 4]);
  });
  it("orders free-insufficient before busy-insufficient", () => {
    const vehicles = [vehicle(1, 5), vehicle(2, 6)];
    const turns = [turn(1, 1, 12)];
    expect(ids(suggestVehicles({ request, vehicles, turns }))).toEqual([2, 1]);
  });
  it("breaks capacity ties by plate", () => {
    const vehicles = [vehicle(2, 20), vehicle(1, 20)];
    expect(ids(suggestVehicles({ request, vehicles, turns: [] }))).toEqual([1, 2]);
  });
  it("treats a request without a weight as fitting everywhere", () => {
    const vehicles = [vehicle(1, 5), vehicle(2, 30)];
    const list = suggestVehicles({ request: { ...request, weightTons: null }, vehicles, turns: [] });
    expect(list.every((s) => !s.insufficientCapacity)).toBe(true);
    expect(ids(list)).toEqual([1, 2]);
  });
  it("fits exactly at the same capacity as the weight", () => {
    const [s] = suggestVehicles({ request, vehicles: [vehicle(1, 10)], turns: [] });
    expect(s.insufficientCapacity).toBe(false);
  });
});

describe("suggestVehicles: busy", () => {
  const vehicles = [vehicle(1, 20)];
  const busy = (turns: SuggestionTurn[]) => suggestVehicles({ request, vehicles, turns })[0].busyUntil;

  it("is free without other turns", () => expect(busy([])).toBeNull());
  it("is busy when another asignado turn overlaps, until its end", () => {
    expect(busy([turn(1, 1, 11)])).toEqual(at(13));
  });
  it("is busy when an en_camino turn overlaps, counting from its departure", () => {
    expect(busy([turn(1, 1, 10, { status: "en_camino", departedAt: at(11, 30) })])).toEqual(at(13, 30));
  });
  it("is free when the other turn ends exactly when this one starts", () => {
    expect(busy([turn(1, 1, 10)])).toBeNull();
  });
  it("is free when the other turn starts exactly when this one ends", () => {
    expect(busy([turn(1, 1, 14)])).toBeNull();
  });
  it("is busy when the other turn starts inside this one", () => {
    expect(busy([turn(1, 1, 13)])).toEqual(at(15));
  });
  it("reports the latest end among overlapping turns", () => {
    expect(busy([turn(1, 1, 11), turn(2, 1, 13, { estimatedDurationMinutes: 240 })])).toEqual(at(17));
  });
  it("uses 120 minutes when the other turn has no estimate", () => {
    expect(busy([turn(1, 1, 11, { estimatedDurationMinutes: null })])).toEqual(at(13));
  });
  it("ignores turns of other vehicles, pendientes, finished and cancelled ones", () => {
    expect(
      busy([
        turn(1, 2, 12),
        turn(2, null, 12, { status: "pendiente" }),
        turn(3, 1, 12, { status: "cumplido" }),
        turn(4, 1, 12, { status: "no_cumplido" }),
        turn(5, 1, 12, { status: "cancelado" }),
      ]),
    ).toBeNull();
  });
  it("ignores the request itself (re-assigning it)", () => {
    expect(busy([turn(100, 1, 12)])).toBeNull();
  });
  it("uses the duration of the request being assigned", () => {
    const [s] = suggestVehicles({ request: { ...request, durationMinutes: 30 }, vehicles, turns: [turn(1, 1, 13)] });
    expect(s.busyUntil).toBeNull();
  });
});

describe("assignmentWarnings", () => {
  it("is empty for a free vehicle that fits", () => {
    expect(assignmentWarnings({ busyUntil: null, capacity: 20, weightTons: 10 })).toEqual([]);
  });
  it("warns that the vehicle is busy until a clock time", () => {
    const [w] = assignmentWarnings({ busyUntil: new Date("2026-11-27T18:30:00Z"), capacity: 20, weightTons: 10 });
    expect(w).toMatch(/ocupado hasta/);
    expect(w).toContain("1:30 p. m.");
  });
  it("warns when the capacity is below the weight", () => {
    const [w] = assignmentWarnings({ busyUntil: null, capacity: 5, weightTons: 10 });
    expect(w).toMatch(/capacidad/);
    expect(w).toContain("5 t");
    expect(w).toContain("10 t");
  });
  it("warns when the capacity is unknown", () => {
    expect(assignmentWarnings({ busyUntil: null, capacity: null, weightTons: 10 })[0]).toMatch(/sin capacidad/i);
  });
  it("does not check the capacity of a request without a weight", () => {
    expect(assignmentWarnings({ busyUntil: null, capacity: 5, weightTons: null })).toEqual([]);
  });
  it("can give both warnings", () => {
    expect(assignmentWarnings({ busyUntil: at(15), capacity: 5, weightTons: 10 })).toHaveLength(2);
  });
});
