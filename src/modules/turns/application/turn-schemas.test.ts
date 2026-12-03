import { describe, expect, it } from "vitest";
import {
  assignSchema,
  createDaySchema,
  enturnSchema,
  idSchema,
  notFulfilledSchema,
  updateTurnSchema,
  uploadRequestSchema,
  windowTimesSchema,
} from "./turn-schemas";

const FILE = "turnos/2026/11/123e4567-e89b-42d3-a456-426614174000.pdf";

describe("windowTimesSchema", () => {
  it("accepts HH:mm times", () => {
    expect(windowTimesSchema.parse({ opensTime: "06:00", closesTime: "18:30" })).toEqual({ opensTime: "06:00", closesTime: "18:30" });
  });
  it("rejects a malformed time", () => {
    expect(windowTimesSchema.safeParse({ opensTime: "6am", closesTime: "18:30" }).success).toBe(false);
    expect(windowTimesSchema.safeParse({ opensTime: "06:00", closesTime: "" }).success).toBe(false);
  });
});

describe("createDaySchema", () => {
  it("requires a valid date", () => {
    expect(createDaySchema.safeParse({ date: "2026-13-40", opensTime: "06:00", closesTime: "18:00" }).success).toBe(false);
    expect(createDaySchema.parse({ date: "2026-11-27", opensTime: "06:00", closesTime: "18:00" }).date).toBe("2026-11-27");
  });
});

describe("enturnSchema", () => {
  const valid = { turnDayId: "3", destination: " Finca La Esperanza ", weightKg: "4,200.00", neededTime: "07:30" };

  it("coerces the id, trims the address and reads the weight in kilograms", () => {
    expect(enturnSchema.parse(valid)).toEqual({
      turnDayId: 3,
      destination: "Finca La Esperanza",
      weightKg: 4200,
      neededTime: "07:30",
      remissionNumber: null,
      notes: null,
      filePath: null,
    });
  });
  it("the note is optional: blank or missing is null, text is trimmed", () => {
    expect(enturnSchema.parse({ ...valid, notes: "  Llamar antes  " }).notes).toBe("Llamar antes");
    expect(enturnSchema.parse({ ...valid, notes: "   " }).notes).toBeNull();
    expect(enturnSchema.parse(valid).notes).toBeNull();
    expect(enturnSchema.safeParse({ ...valid, notes: "x".repeat(501) }).success).toBe(false);
  });
  it("the hour is optional: blank or missing becomes null, a wrong one is still refused", () => {
    expect(enturnSchema.parse({ ...valid, neededTime: "" }).neededTime).toBeNull();
    expect(enturnSchema.parse({ ...valid, neededTime: undefined }).neededTime).toBeNull();
    expect(updateTurnSchema.parse({ destination: "Obra", weightKg: "1500" }).neededTime).toBeNull();
  });
  it("requires address, weight; the hour, when typed, must be valid; the remission number is optional", () => {
    expect(enturnSchema.safeParse({ ...valid, destination: "  " }).success).toBe(false);
    expect(enturnSchema.safeParse({ ...valid, weightKg: "" }).success).toBe(false);
    expect(enturnSchema.safeParse({ ...valid, weightKg: "abc" }).success).toBe(false);
    expect(enturnSchema.safeParse({ ...valid, weightKg: "0" }).success).toBe(false);
    expect(enturnSchema.safeParse({ ...valid, neededTime: "25:00" }).success).toBe(false);
    expect(enturnSchema.safeParse({ ...valid, remissionNumber: "" }).success).toBe(true);
  });
  it("has no product field any more", () => {
    expect(enturnSchema.parse({ ...valid, product: "Cemento" })).not.toHaveProperty("product");
  });
  it("normalizes the remission number and refuses one that cannot be", () => {
    expect(enturnSchema.parse({ ...valid, remissionNumber: " cem - 320 " }).remissionNumber).toBe("CEM-320");
    expect(enturnSchema.safeParse({ ...valid, remissionNumber: "---" }).success).toBe(false);
  });
  it("caps the address", () => {
    expect(enturnSchema.safeParse({ ...valid, destination: "x".repeat(501) }).success).toBe(false);
    expect(enturnSchema.safeParse({ ...valid, destination: "x".repeat(500) }).success).toBe(true);
  });
  it("accepts only a file path of the turns, blank meaning none", () => {
    expect(enturnSchema.parse({ ...valid, filePath: FILE }).filePath).toBe(FILE);
    expect(enturnSchema.parse({ ...valid, filePath: "" }).filePath).toBeNull();
    expect(enturnSchema.safeParse({ ...valid, filePath: "recibos/2026/11/123e4567-e89b-42d3-a456-426614174000.pdf" }).success).toBe(false);
  });
});

describe("updateTurnSchema", () => {
  it("takes address, weight, hour and the remission number", () => {
    expect(updateTurnSchema.parse({ destination: "Obra", weightKg: "1500", neededTime: "14:00", remissionNumber: "rm3 7" })).toEqual({
      destination: "Obra",
      weightKg: 1500,
      neededTime: "14:00",
      remissionNumber: "RM3-7",
      notes: null,
    });
    expect(updateTurnSchema.parse({ destination: "Obra", weightKg: "1500", notes: " Portón " }).notes).toBe("Portón");
    expect(updateTurnSchema.safeParse({ destination: "", weightKg: "1500", neededTime: "14:00" }).success).toBe(false);
  });
});

describe("assignSchema", () => {
  it("accepts a vehicle id with an optional duration, or null to unassign", () => {
    expect(assignSchema.parse({ vehicleId: 4 })).toEqual({ vehicleId: 4 });
    expect(assignSchema.parse({ vehicleId: 4, durationMinutes: 90 })).toEqual({ vehicleId: 4, durationMinutes: 90 });
    expect(assignSchema.parse({ vehicleId: null })).toEqual({ vehicleId: null });
    expect(assignSchema.safeParse({ vehicleId: 0 }).success).toBe(false);
  });
  it("keeps the duration between 5 minutes and a day, in whole minutes", () => {
    for (const durationMinutes of [4, 1441, 90.5]) expect(assignSchema.safeParse({ vehicleId: 4, durationMinutes }).success).toBe(false);
    expect(assignSchema.safeParse({ vehicleId: 4, durationMinutes: 1440 }).success).toBe(true);
  });
});

describe("notFulfilledSchema", () => {
  it("requires a trimmed reason of at most 200 characters", () => {
    expect(notFulfilledSchema.parse("  Se varó  ")).toBe("Se varó");
    expect(notFulfilledSchema.safeParse("  ").success).toBe(false);
    expect(notFulfilledSchema.safeParse("x".repeat(201)).success).toBe(false);
  });
});

describe("uploadRequestSchema", () => {
  it("takes one file with its type and size", () => {
    expect(uploadRequestSchema.parse({ mimeType: "application/pdf", size: 1000 })).toEqual({ mimeType: "application/pdf", size: 1000 });
    expect(uploadRequestSchema.safeParse({ mimeType: "application/pdf", size: -1 }).success).toBe(false);
  });
});

describe("idSchema", () => {
  it("accepts a positive integer only", () => {
    expect(idSchema.parse(4)).toBe(4);
    expect(idSchema.safeParse(0).success).toBe(false);
    expect(idSchema.safeParse(1.5).success).toBe(false);
  });
});
