import { describe, expect, it } from "vitest";
import {
  assertSchedulable,
  canDeleteSchedule,
  canEditSchedule,
  capacityProblem,
  nextScheduleStatus,
  previousPlate,
  SCHEDULE_STATUSES,
  scheduleDateProblem,
  scheduleWarnings,
  warningKey,
} from "./load-schedule";
import { TurnError } from "./turn-error";

const truck = { id: 1, plate: "GZZ184", status: "ACTIVE", capacity: 8 };

describe("nextScheduleStatus", () => {
  it("walks the trip forward and back", () => {
    expect(nextScheduleStatus("por_confirmar", "confirm")).toBe("confirmado");
    expect(nextScheduleStatus("confirmado", "depart")).toBe("en_camino");
    expect(nextScheduleStatus("en_camino", "arrive")).toBe("cumplido");
    expect(nextScheduleStatus("en_camino", "undoDepart")).toBe("confirmado");
    expect(nextScheduleStatus("cumplido", "undoArrive")).toBe("en_camino");
  });

  it("cancels only what has not finished", () => {
    for (const status of ["por_confirmar", "confirmado", "en_camino"] as const) expect(nextScheduleStatus(status, "cancel")).toBe("cancelado");
    for (const status of ["cumplido", "cancelado"] as const) expect(nextScheduleStatus(status, "cancel")).toBeNull();
  });

  it("refuses skipping a step", () => {
    expect(nextScheduleStatus("por_confirmar", "depart")).toBeNull();
    expect(nextScheduleStatus("confirmado", "arrive")).toBeNull();
    expect(nextScheduleStatus("confirmado", "confirm")).toBeNull();
  });
});

describe("editing and deleting", () => {
  it("lets the admin edit pending and confirmed rows, the proposer only pending ones", () => {
    expect(SCHEDULE_STATUSES.filter((s) => canEditSchedule("admin", s))).toEqual(["por_confirmar", "confirmado"]);
    expect(SCHEDULE_STATUSES.filter((s) => canEditSchedule("proposer", s))).toEqual(["por_confirmar"]);
  });

  it("lets only the proposer delete, and only pending rows", () => {
    expect(SCHEDULE_STATUSES.filter((s) => canDeleteSchedule("proposer", s))).toEqual(["por_confirmar"]);
    expect(SCHEDULE_STATUSES.filter((s) => canDeleteSchedule("admin", s))).toEqual([]);
  });
});

describe("scheduleDateProblem", () => {
  it("keeps the proposer on today or later", () => {
    expect(scheduleDateProblem("proposer", "2026-12-30", "2026-12-30")).toBeNull();
    expect(scheduleDateProblem("proposer", "2027-01-02", "2026-12-30")).toBeNull();
    expect(scheduleDateProblem("proposer", "2026-12-29", "2026-12-30")).toMatch(/hoy o una fecha posterior/);
  });

  it("does not limit the admin", () => {
    expect(scheduleDateProblem("admin", "2026-12-01", "2026-12-30")).toBeNull();
  });
});

describe("capacity", () => {
  it("accepts a trip up to the capacity", () => {
    expect(capacityProblem(8, truck)).toBeNull();
  });

  it("names the excess and a missing capacity", () => {
    expect(capacityProblem(8.001, truck)).toMatch(/8,001 t.*8 t/);
    expect(capacityProblem(1, { ...truck, capacity: null })).toMatch(/no tiene capacidad registrada/);
  });

  it("refuses a vehicle that is gone, inactive or too small", () => {
    expect(() => assertSchedulable(null, 1)).toThrow(TurnError);
    expect(() => assertSchedulable({ ...truck, status: "SOLD" }, 1)).toThrow(/activos/);
    expect(() => assertSchedulable(truck, 9)).toThrow(/supera/);
    expect(() => assertSchedulable(truck, 8)).not.toThrow();
  });
});

describe("previousPlate", () => {
  it("shows the proposed plate only when the vehicle changed", () => {
    expect(previousPlate({ plate: "TRN084", proposedPlate: "GZZ184" })).toBe("GZZ184");
    expect(previousPlate({ plate: "GZZ184", proposedPlate: "GZZ184" })).toBeNull();
    expect(previousPlate({ plate: "GZZ184", proposedPlate: null })).toBeNull();
  });
});

describe("scheduleWarnings", () => {
  it("lists every trip of a vehicle on a date", () => {
    const warnings = scheduleWarnings([
      { date: "2026-12-30", vehicleId: 1, supplier: "Finca", weightTons: 8 },
      { date: "2026-12-30", vehicleId: 1, supplier: "Italcol", weightTons: 2.5 },
      { date: "2026-12-31", vehicleId: 1, supplier: "Contegral", weightTons: 1 },
      { date: "2026-12-30", vehicleId: null, supplier: "Finca", weightTons: 1 },
    ]);
    expect(warnings).toEqual({
      [warningKey("2026-12-30", 1)]: "Ya tiene cargue programado: Finca, 8 t · Italcol, 2,5 t",
      [warningKey("2026-12-31", 1)]: "Ya tiene cargue programado: Contegral, 1 t",
    });
  });
});
