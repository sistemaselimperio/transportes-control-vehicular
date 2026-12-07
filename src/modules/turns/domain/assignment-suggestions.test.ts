import { describe, expect, it } from "vitest";
import {
  assessCapacity,
  assessVehicle,
  blockMessage,
  dayLoadLabel,
  rankVehicles,
  vehicleLoad,
  type LoadTurn,
  type SuggestionVehicle,
} from "./assignment-suggestions";

const vehicle = (id: number, capacity: number | null, over: Partial<SuggestionVehicle> = {}): SuggestionVehicle => ({
  id,
  plate: `AAA${String(id).padStart(3, "0")}`,
  capacity,
  status: "ACTIVE",
  ...over,
});

const turn = (id: number, vehicleId: number | null, weightTons: number | null, over: Partial<LoadTurn> = {}): LoadTurn => ({
  id,
  vehicleId,
  status: "asignado",
  weightTons,
  ...over,
});

/** Capacity 30 with 10 + 8 + 5 + 4 already assigned: 27 loaded, 3 available. */
const loaded = [turn(1, 1, 10), turn(2, 1, 8), turn(3, 1, 5), turn(4, 1, 4)];

describe("vehicleLoad", () => {
  it("sums the weight of every request assigned to the vehicle", () => {
    expect(vehicleLoad(1, loaded)).toBe(27);
  });
  it("is 0 for a vehicle without requests", () => {
    expect(vehicleLoad(9, loaded)).toBe(0);
  });
  it("ignores requests of other vehicles and unassigned ones", () => {
    expect(vehicleLoad(1, [turn(1, 1, 10), turn(2, 2, 7), turn(3, null, 6, { status: "pendiente" })])).toBe(10);
  });
  it("does not count cancelled or not fulfilled requests", () => {
    const turns = [turn(1, 1, 10), turn(2, 1, 8, { status: "cancelado" }), turn(3, 1, 5, { status: "no_cumplido" })];
    expect(vehicleLoad(1, turns)).toBe(10);
  });
  it("counts en_camino and cumplido requests of the day", () => {
    const turns = [turn(1, 1, 10, { status: "en_camino" }), turn(2, 1, 8, { status: "cumplido" })];
    expect(vehicleLoad(1, turns)).toBe(18);
  });
  it("leaves out the request being assigned or edited", () => {
    expect(vehicleLoad(1, loaded, 2)).toBe(19);
  });
  it("counts a request without a weight as 0", () => {
    expect(vehicleLoad(1, [turn(1, 1, null), turn(2, 1, 4)])).toBe(4);
  });
  it("adds decimals without floating point noise", () => {
    expect(vehicleLoad(1, [turn(1, 1, 0.1), turn(2, 1, 0.2)])).toBe(0.3);
  });
});

describe("assessCapacity", () => {
  const base = { plate: "TRN084", capacity: 30, load: 27 };

  it("fits a request that is within the available capacity", () => {
    expect(assessCapacity({ ...base, requestTons: 3 })).toMatchObject({ state: "fits", available: 3, missing: 0 });
  });
  it("blocks one that is over it and says how much is missing", () => {
    expect(assessCapacity({ ...base, requestTons: 5 })).toMatchObject({ state: "short", available: 3, missing: 2 });
  });
  it("blocks a vehicle without a registered capacity", () => {
    expect(assessCapacity({ plate: "TRN084", capacity: null, load: 0, requestTons: 1 })).toMatchObject({ state: "no_capacity", available: null });
  });
  it("shows an exceeded vehicle (capacity lowered later) as exceeded and blocks any weight", () => {
    const o = assessCapacity({ plate: "TRN084", capacity: 20, load: 27, requestTons: 2 });
    expect(o).toMatchObject({ state: "short", exceeded: true, available: -7, missing: 9 });
    expect(assessCapacity({ ...base, requestTons: 1 }).exceeded).toBe(false);
  });
  it("reports how much of the capacity is used", () => {
    expect(assessCapacity({ ...base, requestTons: 1 }).usedRatio).toBeCloseTo(0.9);
    expect(assessCapacity({ plate: "X", capacity: 20, load: 27, requestTons: 1 }).usedRatio).toBeCloseTo(1.35);
    expect(assessCapacity({ plate: "X", capacity: null, load: 4, requestTons: 1 }).usedRatio).toBe(0);
  });
  it("fits exactly the available tons", () => {
    expect(assessCapacity({ ...base, requestTons: 3 }).state).toBe("fits");
    expect(assessCapacity({ ...base, requestTons: 3.001 }).state).toBe("short");
  });
  it("lets a request without weight through on a vehicle with capacity", () => {
    expect(assessCapacity({ ...base, requestTons: 0 }).state).toBe("fits");
    expect(assessCapacity({ plate: "X", capacity: 20, load: 27, requestTons: 0 }).state).toBe("fits");
  });
});

describe("blockMessage", () => {
  it("is null when the request fits", () => {
    expect(blockMessage(assessCapacity({ plate: "TRN-084", capacity: 30, load: 25, requestTons: 5 }))).toBeNull();
  });
  it("says how many tons the vehicle has and how many are missing", () => {
    const o = assessCapacity({ plate: "TRN-084", capacity: 30, load: 27, requestTons: 5 });
    expect(blockMessage(o)).toBe("El carro TRN-084 solo tiene 3 t disponibles ese día (faltan 2 t).");
  });
  it("names the day as asked", () => {
    const o = assessCapacity({ plate: "TRN-084", capacity: 30, load: 27, requestTons: 5 });
    expect(blockMessage(o, "hoy")).toBe("El carro TRN-084 solo tiene 3 t disponibles hoy (faltan 2 t).");
  });
  it("uses a decimal comma", () => {
    const o = assessCapacity({ plate: "TRN-084", capacity: 30, load: 27, requestTons: 3.5 });
    expect(blockMessage(o)).toBe("El carro TRN-084 solo tiene 3 t disponibles ese día (faltan 0,5 t).");
  });
  it("never reports negative tons for an exceeded vehicle", () => {
    const o = assessCapacity({ plate: "TRN-084", capacity: 20, load: 27, requestTons: 2 });
    expect(blockMessage(o)).toBe("El carro TRN-084 solo tiene 0 t disponibles ese día (faltan 9 t).");
  });
  it("asks to register the capacity when there is none", () => {
    const o = assessCapacity({ plate: "TRN-084", capacity: null, load: 0, requestTons: 1 });
    expect(blockMessage(o)).toBe("El carro TRN-084 no tiene capacidad registrada; regístrala en Vehículos.");
  });
});

describe("assessVehicle", () => {
  it("is the example: capacity 30 with 10, 8, 5 and 4 assigned leaves 3 t, so 5 t is blocked", () => {
    const o = assessVehicle(vehicle(1, 30), 5, loaded);
    expect(o).toMatchObject({ vehicleId: 1, load: 27, available: 3, state: "short", missing: 2 });
  });
  it("frees the request's own tons when it is reassigned or edited", () => {
    const o = assessVehicle(vehicle(1, 30), 5, loaded, 3);
    expect(o).toMatchObject({ load: 22, available: 8, state: "fits" });
  });
  it("starts the next day fresh because only the turns given count", () => {
    expect(assessVehicle(vehicle(1, 30), 5, []).available).toBe(30);
  });
  it("does not count cancelled or not fulfilled requests", () => {
    const turns = [turn(1, 1, 25, { status: "cancelado" }), turn(2, 1, 4, { status: "no_cumplido" })];
    expect(assessVehicle(vehicle(1, 30), 30, turns).state).toBe("fits");
  });
});

describe("rankVehicles", () => {
  const ids = (list: ReturnType<typeof rankVehicles>) => list.map((o) => o.vehicleId);

  it("puts the vehicles that fit first, the tightest fit first", () => {
    const vehicles = [vehicle(1, 34), vehicle(2, 12), vehicle(3, 20)];
    expect(ids(rankVehicles({ requestId: 100, requestTons: 10, vehicles, turns: [] }))).toEqual([2, 3, 1]);
  });
  it("ranks by what is left after placing the request, not by raw capacity", () => {
    // 1: 34 t with 20 loaded -> 14 free, 4 left. 2: 12 t empty -> 2 left.
    const vehicles = [vehicle(1, 34), vehicle(2, 12)];
    const turns = [turn(1, 1, 20)];
    expect(ids(rankVehicles({ requestId: 100, requestTons: 10, vehicles, turns }))).toEqual([2, 1]);
  });
  it("then the vehicles that do not fit, the ones missing less first, then the ones without capacity", () => {
    const vehicles = [vehicle(1, null), vehicle(2, 5), vehicle(3, 8), vehicle(4, 20)];
    expect(ids(rankVehicles({ requestId: 100, requestTons: 10, vehicles, turns: [] }))).toEqual([4, 3, 2, 1]);
  });
  it("breaks ties by plate", () => {
    const vehicles = [vehicle(2, 20), vehicle(1, 20)];
    expect(ids(rankVehicles({ requestId: 100, requestTons: 10, vehicles, turns: [] }))).toEqual([1, 2]);
  });
  it("offers every active vehicle, with or without capacity, and no other", () => {
    const vehicles = [vehicle(1, 20), vehicle(2, null), vehicle(3, 20, { status: "IDLE" }), vehicle(4, 20, { status: "SOLD" })];
    expect(ids(rankVehicles({ requestId: 100, requestTons: 5, vehicles, turns: [] }))).toEqual([1, 2]);
  });
  it("leaves out the request itself when it is reassigned", () => {
    const vehicles = [vehicle(1, 10), vehicle(2, 10)];
    const turns = [turn(100, 1, 9)];
    const out = rankVehicles({ requestId: 100, requestTons: 9, vehicles, turns });
    expect(out.find((o) => o.vehicleId === 1)).toMatchObject({ load: 0, state: "fits" });
  });
  it("treats a request without weight as fitting every vehicle with capacity", () => {
    const vehicles = [vehicle(1, 5), vehicle(2, 30)];
    expect(rankVehicles({ requestId: 100, requestTons: null, vehicles, turns: [] }).map((o) => o.state)).toEqual(["fits", "fits"]);
  });
  it("shows an exceeded vehicle after the ones that fit", () => {
    const vehicles = [vehicle(1, 20), vehicle(2, 40)];
    const turns = [turn(1, 1, 27)];
    const out = rankVehicles({ requestId: 100, requestTons: 5, vehicles, turns });
    expect(ids(out)).toEqual([2, 1]);
    expect(out[1].exceeded).toBe(true);
  });
});

describe("dayLoadLabel", () => {
  it("shows the load of the vehicle today", () => {
    expect(dayLoadLabel({ load: 27, capacity: 30, today: true })).toBe("27 de 30 t hoy");
  });
  it("names the day when the jornada is not today", () => {
    expect(dayLoadLabel({ load: 8.5, capacity: 30, today: false })).toBe("8,5 de 30 t ese día");
  });
});
