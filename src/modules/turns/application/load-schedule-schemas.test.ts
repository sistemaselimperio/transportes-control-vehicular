import { describe, expect, it } from "vitest";
import { scheduleInputSchema, scheduleSeenSchema } from "./load-schedule-schemas";

const input = { date: "2026-12-30", vehicleId: "3", supplier: "Finca", destinations: "  La Y, El Roble ", weightKg: "8.000" };
const messageOf = (over: Record<string, unknown>) => scheduleInputSchema.safeParse({ ...input, ...over }).error?.issues[0]?.message;

describe("scheduleInputSchema", () => {
  it("reads the form, with the weight typed in kilograms and stored in tons", () => {
    expect(scheduleInputSchema.parse(input)).toEqual({ date: "2026-12-30", vehicleId: 3, supplier: "Finca", destinations: "La Y, El Roble", weightTons: 8 });
    expect(scheduleInputSchema.parse({ ...input, weightKg: "4,250.00" }).weightTons).toBe(4.25);
  });

  it("refuses a date that does not exist", () => {
    for (const date of ["", "30/12/2026", "2026-02-31"]) expect(messageOf({ date })).toBe("Elige una fecha.");
  });

  it("requires a vehicle and one of the suppliers", () => {
    expect(messageOf({ vehicleId: "" })).toBe("Elige un vehículo.");
    expect(messageOf({ supplier: "Otro" })).toBe("Elige un proveedor.");
  });

  it("requires destinations of up to 300 characters", () => {
    expect(messageOf({ destinations: "  " })).toBe("Escribe los destinos.");
    expect(messageOf({ destinations: "a".repeat(301) })).toBe("Los destinos no pueden pasar de 300 caracteres.");
  });

  it("refuses a weight that is not a positive number of kilograms", () => {
    for (const weightKg of ["", "0", "-5", "0,4", "200000"]) expect(messageOf({ weightKg })).toMatch(/peso/i);
  });
});

describe("scheduleSeenSchema", () => {
  it("takes the row and the version the user saw", () => {
    expect(scheduleSeenSchema.parse({ id: 1, version: 2 })).toEqual({ id: 1, version: 2 });
    expect(scheduleSeenSchema.safeParse({ id: 1 }).success).toBe(false);
  });
});
