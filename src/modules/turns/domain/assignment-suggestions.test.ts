import { describe, expect, it } from "vitest";
import {
  assessCapacity,
  assessVehicle,
  blockMessage,
  rankVehicles,
  tripCount,
  dayLoadLabel,
  tripsLabel,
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

const turn = (id: number, vehicleId: number | null, over: Partial<LoadTurn> = {}): LoadTurn => ({
  id,
  vehicleId,
  status: "asignado",
  weightTons: 1,
  ...over,
});

/** Vehicle 1 with three trips on the jornada (10 t, 5 t and 2.5 t). */
const threeTrips = [turn(1, 1, { weightTons: 10 }), turn(2, 1, { weightTons: 5 }), turn(3, 1, { weightTons: 2.5 })];

describe("tripCount", () => {
  it("counts every request assigned to the vehicle, without a limit", () => {
    expect(tripCount(1, threeTrips)).toBe(3);
    expect(tripCount(1, [...threeTrips, turn(4, 1), turn(5, 1)])).toBe(5);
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

describe("vehicleLoad", () => {
  it("sums the tons of the requests of the vehicle that day", () => {
    expect(vehicleLoad(1, threeTrips)).toBe(17.5);
  });
  it("counts a request without weight as 0", () => {
    expect(vehicleLoad(1, [turn(1, 1, { weightTons: null }), turn(2, 1, { weightTons: 4 })])).toBe(4);
  });
  it("ignores other vehicles, cancelled and not fulfilled requests", () => {
    const turns = [turn(1, 1, { weightTons: 4 }), turn(2, 2, { weightTons: 9 }), turn(3, 1, { status: "cancelado", weightTons: 7 }), turn(4, 1, { status: "no_cumplido", weightTons: 7 })];
    expect(vehicleLoad(1, turns)).toBe(4);
  });
  it("leaves out the request being assigned or edited", () => {
    expect(vehicleLoad(1, threeTrips, 1)).toBe(7.5);
  });
  it("rounds to three decimals", () => {
    expect(vehicleLoad(1, [turn(1, 1, { weightTons: 0.1 }), turn(2, 1, { weightTons: 0.2 })])).toBe(0.3);
  });
});

describe("assessCapacity", () => {
  const base = { plate: "TRN084", capacity: 30, load: 0, trips: 0 };

  it("fits a request within the capacity of the vehicle", () => {
    expect(assessCapacity({ ...base, requestTons: 30 })).toMatchObject({ state: "fits", missing: 0, remaining: 0 });
  });
  it("blocks one that is over it and says how much is missing", () => {
    expect(assessCapacity({ ...base, requestTons: 32 })).toMatchObject({ state: "short", missing: 2 });
  });
  it("is per trip: neither the other trips nor the day load of the vehicle reduce the capacity", () => {
    expect(assessCapacity({ ...base, trips: 5, load: 80, requestTons: 30 })).toMatchObject({ state: "fits", missing: 0 });
  });
  it("never blocks by the number of trips", () => {
    expect(assessCapacity({ ...base, trips: 3, requestTons: 1 }).state).toBe("fits");
    expect(assessCapacity({ ...base, trips: 10, requestTons: 1 }).state).toBe("fits");
  });
  it("blocks a vehicle without a registered capacity", () => {
    expect(assessCapacity({ plate: "TRN084", capacity: null, load: 0, trips: 0, requestTons: 1 })).toMatchObject({
      state: "no_capacity",
      available: null,
      remaining: null,
      usedRatio: 0,
      exceeded: false,
    });
  });
  it("fits exactly the capacity and not a thousandth more", () => {
    expect(assessCapacity({ ...base, requestTons: 30 }).state).toBe("fits");
    expect(assessCapacity({ ...base, requestTons: 30.001 }).state).toBe("short");
  });
  it("lets a request without weight through on a vehicle with capacity", () => {
    expect(assessCapacity({ ...base, requestTons: 0 }).state).toBe("fits");
  });
  it("reports what is left of the day and how much of it is used", () => {
    expect(assessCapacity({ ...base, load: 12, requestTons: 5 })).toMatchObject({ load: 12, available: 18, usedRatio: 0.4, exceeded: false });
  });
  it("marks the day as exceeded, informatively, without blocking", () => {
    expect(assessCapacity({ ...base, load: 35, requestTons: 5 })).toMatchObject({ available: -5, exceeded: true, state: "fits" });
    expect(assessCapacity({ ...base, load: 30, requestTons: 5 }).exceeded).toBe(false);
  });
});

describe("blockMessage", () => {
  it("is null when the request fits", () => {
    expect(blockMessage(assessCapacity({ plate: "TRN-084", capacity: 30, load: 90, trips: 4, requestTons: 5 }))).toBeNull();
  });
  it("says the capacity of the vehicle and how many tons are missing", () => {
    const o = assessCapacity({ plate: "TRN-084", capacity: 30, load: 0, trips: 0, requestTons: 32 });
    expect(blockMessage(o)).toBe("El carro TRN-084 tiene capacidad de 30 t; faltan 2 t.");
  });
  it("uses a decimal comma", () => {
    const o = assessCapacity({ plate: "TRN-084", capacity: 30, load: 0, trips: 0, requestTons: 30.5 });
    expect(blockMessage(o)).toBe("El carro TRN-084 tiene capacidad de 30 t; faltan 0,5 t.");
  });
  it("asks to register the capacity when there is none", () => {
    const o = assessCapacity({ plate: "TRN-084", capacity: null, load: 0, trips: 0, requestTons: 1 });
    expect(blockMessage(o)).toBe("El carro TRN-084 no tiene capacidad registrada; regístrala en Vehículos.");
  });
});

describe("assessVehicle", () => {
  it("does not block a fourth trip", () => {
    expect(assessVehicle(vehicle(1, 30), 5, [...threeTrips])).toMatchObject({ vehicleId: 1, trips: 3, load: 17.5, state: "fits" });
  });
  it("does not block when the day already carries more than the capacity", () => {
    const heavy = [turn(1, 1, { weightTons: 25 }), turn(2, 1, { weightTons: 25 })];
    expect(assessVehicle(vehicle(1, 30), 5, heavy)).toMatchObject({ load: 50, exceeded: true, state: "fits" });
  });
  it("frees the request's own trip and tons when it is reassigned or edited", () => {
    expect(assessVehicle(vehicle(1, 30), 5, threeTrips, 3)).toMatchObject({ trips: 2, load: 15, state: "fits" });
  });
  it("starts the next day fresh because only the turns given count", () => {
    expect(assessVehicle(vehicle(1, 30), 5, [])).toMatchObject({ trips: 0, load: 0 });
  });
  it("does not count cancelled or not fulfilled requests", () => {
    const turns = [turn(1, 1), turn(2, 1), turn(3, 1, { status: "cancelado" }), turn(4, 1, { status: "no_cumplido" })];
    expect(assessVehicle(vehicle(1, 30), 5, turns).trips).toBe(2);
  });
  it("blocks a request heavier than the vehicle", () => {
    expect(assessVehicle(vehicle(1, 30), 31, []).state).toBe("short");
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
  it("does not push a vehicle with many trips down: only the capacity of the trip and the trips break ties", () => {
    const vehicles = [vehicle(1, 10), vehicle(2, 20), vehicle(3, null), vehicle(4, 5)];
    const turns = [turn(10, 1, { weightTons: 40 }), turn(11, 1), turn(12, 1), turn(13, 1)];
    const out = rankVehicles({ requestId: 100, requestTons: 8, vehicles, turns });
    expect(ids(out)).toEqual([1, 2, 4, 3]);
    expect(out[0]).toMatchObject({ state: "fits", trips: 4, exceeded: true });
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
  it("reports when an en_camino request of the vehicle left, without changing the order or the state", () => {
    const vehicles = [vehicle(1, 20), vehicle(2, 20)];
    const departedAt = new Date("2026-11-27T13:20:00Z");
    const turns = [turn(10, 1, { status: "en_camino", departedAt }), turn(11, 2, { status: "asignado", departedAt: null })];
    const out = rankVehicles({ requestId: 100, requestTons: 5, vehicles, turns });
    expect(out.map((o) => o.vehicleId)).toEqual(rankVehicles({ requestId: 100, requestTons: 5, vehicles, turns: [turn(10, 1), turn(11, 2)] }).map((o) => o.vehicleId));
    expect(out.find((o) => o.vehicleId === 1)).toMatchObject({ onRoadSince: departedAt, state: "fits" });
    expect(out.find((o) => o.vehicleId === 2)?.onRoadSince ?? null).toBeNull();
  });
  it("does not report a finished trip as on the road", () => {
    const turns = [turn(10, 1, { status: "cumplido", departedAt: new Date("2026-11-27T13:20:00Z") })];
    const out = rankVehicles({ requestId: 100, requestTons: 5, vehicles: [vehicle(1, 20)], turns });
    expect(out[0].onRoadSince ?? null).toBeNull();
  });
  it("treats a request without weight as fitting every vehicle with capacity", () => {
    const vehicles = [vehicle(1, 5), vehicle(2, 30)];
    expect(rankVehicles({ requestId: 100, requestTons: null, vehicles, turns: [] }).map((o) => o.state)).toEqual(["fits", "fits"]);
  });
});

describe("tripsLabel", () => {
  it("uses the singular for one trip", () => {
    expect(tripsLabel(1)).toBe("1 viaje");
  });
  it("uses the plural otherwise, without a maximum", () => {
    expect(tripsLabel(0)).toBe("0 viajes");
    expect(tripsLabel(2)).toBe("2 viajes");
    expect(tripsLabel(5)).toBe("5 viajes");
  });
});

describe("dayLoadLabel", () => {
  it("shows the load of the vehicle against its capacity today", () => {
    expect(dayLoadLabel({ load: 27, capacity: 30, today: true })).toBe("27 de 30 t hoy");
  });
  it("names the day when the jornada is not today, with a decimal comma", () => {
    expect(dayLoadLabel({ load: 27.5, capacity: 30, today: false })).toBe("27,5 de 30 t ese día");
  });
});
