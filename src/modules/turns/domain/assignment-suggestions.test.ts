import { describe, expect, it } from "vitest";
import {
  assessCapacity,
  assessVehicle,
  blockMessage,
  MAX_TRIPS_PER_DAY,
  rankVehicles,
  tripCount,
  tripsLabel,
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

const turn = (id: number, vehicleId: number | null, over: Partial<LoadTurn> = {}): LoadTurn => ({
  id,
  vehicleId,
  status: "asignado",
  ...over,
});

/** Vehicle 1 with three trips on the jornada. */
const threeTrips = [turn(1, 1), turn(2, 1), turn(3, 1)];

describe("MAX_TRIPS_PER_DAY", () => {
  it("is 3", () => {
    expect(MAX_TRIPS_PER_DAY).toBe(3);
  });
});

describe("tripCount", () => {
  it("counts every request assigned to the vehicle", () => {
    expect(tripCount(1, threeTrips)).toBe(3);
  });
  it("is 0 for a vehicle without requests", () => {
    expect(tripCount(9, threeTrips)).toBe(0);
  });
  it("ignores requests of other vehicles and unassigned ones", () => {
    expect(tripCount(1, [turn(1, 1), turn(2, 2), turn(3, null, { status: "pendiente" })])).toBe(1);
  });
  it("does not count cancelled or not fulfilled requests", () => {
    const turns = [turn(1, 1), turn(2, 1, { status: "cancelado" }), turn(3, 1, { status: "no_cumplido" })];
    expect(tripCount(1, turns)).toBe(1);
  });
  it("counts en_camino and cumplido requests of the day", () => {
    expect(tripCount(1, [turn(1, 1, { status: "en_camino" }), turn(2, 1, { status: "cumplido" })])).toBe(2);
  });
  it("leaves out the request being assigned or edited", () => {
    expect(tripCount(1, threeTrips, 2)).toBe(2);
  });
});

describe("assessCapacity", () => {
  const base = { plate: "TRN084", capacity: 30, trips: 0 };

  it("fits a request within the capacity of the vehicle", () => {
    expect(assessCapacity({ ...base, requestTons: 30 })).toMatchObject({ state: "fits", missing: 0, remaining: 0 });
  });
  it("blocks one that is over it and says how much is missing", () => {
    expect(assessCapacity({ ...base, requestTons: 32 })).toMatchObject({ state: "short", missing: 2 });
  });
  it("is per trip: the other trips of the day do not reduce the capacity", () => {
    expect(assessCapacity({ ...base, trips: 2, requestTons: 30 }).state).toBe("fits");
  });
  it("blocks a vehicle without a registered capacity", () => {
    expect(assessCapacity({ plate: "TRN084", capacity: null, trips: 0, requestTons: 1 })).toMatchObject({ state: "no_capacity", remaining: null });
  });
  it("fits exactly the capacity and not a thousandth more", () => {
    expect(assessCapacity({ ...base, requestTons: 30 }).state).toBe("fits");
    expect(assessCapacity({ ...base, requestTons: 30.001 }).state).toBe("short");
  });
  it("lets a request without weight through on a vehicle with capacity", () => {
    expect(assessCapacity({ ...base, requestTons: 0 }).state).toBe("fits");
  });
  it("is full at the maximum of trips, whatever the weight", () => {
    expect(assessCapacity({ ...base, trips: 3, requestTons: 1 })).toMatchObject({ state: "full", trips: 3 });
    expect(assessCapacity({ ...base, trips: 2, requestTons: 1 }).state).toBe("fits");
  });
  it("reports how much of the vehicle the request fills", () => {
    expect(assessCapacity({ ...base, requestTons: 15 }).fillRatio).toBeCloseTo(0.5);
    expect(assessCapacity({ plate: "X", capacity: null, trips: 0, requestTons: 1 }).fillRatio).toBe(0);
  });
});

describe("blockMessage", () => {
  it("is null when the request fits", () => {
    expect(blockMessage(assessCapacity({ plate: "TRN-084", capacity: 30, trips: 2, requestTons: 5 }))).toBeNull();
  });
  it("says the capacity of the vehicle and how many tons are missing", () => {
    const o = assessCapacity({ plate: "TRN-084", capacity: 30, trips: 0, requestTons: 32 });
    expect(blockMessage(o)).toBe("El carro TRN-084 tiene capacidad de 30 t; faltan 2 t.");
  });
  it("uses a decimal comma", () => {
    const o = assessCapacity({ plate: "TRN-084", capacity: 30, trips: 0, requestTons: 30.5 });
    expect(blockMessage(o)).toBe("El carro TRN-084 tiene capacidad de 30 t; faltan 0,5 t.");
  });
  it("asks to register the capacity when there is none", () => {
    const o = assessCapacity({ plate: "TRN-084", capacity: null, trips: 0, requestTons: 1 });
    expect(blockMessage(o)).toBe("El carro TRN-084 no tiene capacidad registrada; regístrala en Vehículos.");
  });
  it("says the vehicle already has 3 trips, naming the day as asked", () => {
    const o = assessCapacity({ plate: "TRN-084", capacity: 30, trips: 3, requestTons: 1 });
    expect(blockMessage(o)).toBe("El carro TRN-084 ya tiene 3 viajes ese día.");
    expect(blockMessage(o, "hoy")).toBe("El carro TRN-084 ya tiene 3 viajes hoy.");
  });
  it("reports the trips before the capacity", () => {
    const o = assessCapacity({ plate: "TRN-084", capacity: 5, trips: 3, requestTons: 9 });
    expect(blockMessage(o, "hoy")).toBe("El carro TRN-084 ya tiene 3 viajes hoy.");
  });
});

describe("assessVehicle", () => {
  it("blocks a fourth trip", () => {
    expect(assessVehicle(vehicle(1, 30), 5, [...threeTrips])).toMatchObject({ vehicleId: 1, trips: 3, state: "full" });
  });
  it("frees the request's own trip when it is reassigned or edited", () => {
    expect(assessVehicle(vehicle(1, 30), 5, threeTrips, 3)).toMatchObject({ trips: 2, state: "fits" });
  });
  it("starts the next day fresh because only the turns given count", () => {
    expect(assessVehicle(vehicle(1, 30), 5, []).trips).toBe(0);
  });
  it("does not count cancelled or not fulfilled requests", () => {
    const turns = [turn(1, 1), turn(2, 1), turn(3, 1, { status: "cancelado" }), turn(4, 1, { status: "no_cumplido" })];
    expect(assessVehicle(vehicle(1, 30), 5, turns).state).toBe("fits");
  });
});

describe("rankVehicles", () => {
  const ids = (list: ReturnType<typeof rankVehicles>) => list.map((o) => o.vehicleId);

  it("puts the vehicles that fit first, the tightest fit first", () => {
    const vehicles = [vehicle(1, 34), vehicle(2, 12), vehicle(3, 20)];
    expect(ids(rankVehicles({ requestId: 100, requestTons: 10, vehicles, turns: [] }))).toEqual([2, 3, 1]);
  });
  it("breaks fit ties by fewer trips that day, then by plate", () => {
    const vehicles = [vehicle(1, 20), vehicle(2, 20), vehicle(3, 20)];
    const turns = [turn(10, 1), turn(11, 3), turn(12, 3)];
    expect(ids(rankVehicles({ requestId: 100, requestTons: 10, vehicles, turns }))).toEqual([2, 1, 3]);
  });
  it("then the vehicles that do not fit, the ones missing less first, then the ones without capacity", () => {
    const vehicles = [vehicle(1, null), vehicle(2, 5), vehicle(3, 8), vehicle(4, 20)];
    expect(ids(rankVehicles({ requestId: 100, requestTons: 10, vehicles, turns: [] }))).toEqual([4, 3, 2, 1]);
  });
  it("puts the vehicles with 3 trips last with the disabled ones", () => {
    const vehicles = [vehicle(1, 10), vehicle(2, 20), vehicle(3, null), vehicle(4, 5)];
    const turns = [turn(10, 1), turn(11, 1), turn(12, 1)];
    const out = rankVehicles({ requestId: 100, requestTons: 8, vehicles, turns });
    expect(ids(out)).toEqual([2, 4, 3, 1]);
    expect(out.at(-1)?.state).toBe("full");
  });
  it("offers every active vehicle, with or without capacity, and no other", () => {
    const vehicles = [vehicle(1, 20), vehicle(2, null), vehicle(3, 20, { status: "IDLE" }), vehicle(4, 20, { status: "SOLD" })];
    expect(ids(rankVehicles({ requestId: 100, requestTons: 5, vehicles, turns: [] }))).toEqual([1, 2]);
  });
  it("leaves out the request itself when it is reassigned", () => {
    const vehicles = [vehicle(1, 10), vehicle(2, 10)];
    const turns = [turn(100, 1), turn(101, 1), turn(102, 1)];
    const out = rankVehicles({ requestId: 100, requestTons: 9, vehicles, turns });
    expect(out.find((o) => o.vehicleId === 1)).toMatchObject({ trips: 2, state: "fits" });
  });
  it("treats a request without weight as fitting every vehicle with capacity", () => {
    const vehicles = [vehicle(1, 5), vehicle(2, 30)];
    expect(rankVehicles({ requestId: 100, requestTons: null, vehicles, turns: [] }).map((o) => o.state)).toEqual(["fits", "fits"]);
  });
});

describe("tripsLabel", () => {
  it("shows the trips of the vehicle today", () => {
    expect(tripsLabel({ trips: 2, today: true })).toBe("2/3 viajes hoy");
  });
  it("names the day when the jornada is not today", () => {
    expect(tripsLabel({ trips: 3, today: false })).toBe("3/3 viajes ese día");
  });
});
