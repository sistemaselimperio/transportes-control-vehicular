import { describe, expect, it } from "vitest";
import {
  assignSchema,
  enturnSchema,
  idSchema,
  notFulfilledSchema,
  updateTurnSchema,
  uploadRequestSchema,
  receptionSchema,
} from "./turn-schemas";

const FILE = "turnos/2026/11/123e4567-e89b-42d3-a456-426614174000.pdf";

describe("receptionSchema", () => {
  const form = { earlyOpensTime: "07:00", earlyClosesTime: "17:00", opensTime: "06:00", closesTime: "18:30" };

  it("reads the next day's early hours and today's same-day window with its switch", () => {
    expect(receptionSchema.parse({ ...form, dayWindowEnabled: "true" })).toEqual({
      nextEarly: { opensTime: "07:00", closesTime: "17:00" },
      day: { enabled: true, opensTime: "06:00", closesTime: "18:30" },
    });
    expect(receptionSchema.parse({ ...form, dayWindowEnabled: "false" }).day).toEqual({ enabled: false, opensTime: "06:00", closesTime: "18:30" });
  });
  it("has no same-day window when the form does not send one", () => {
    expect(receptionSchema.parse({ earlyOpensTime: "07:00", earlyClosesTime: "17:00" })).toEqual({ nextEarly: { opensTime: "07:00", closesTime: "17:00" }, day: null });
  });
  it("has neither window when the form sends nothing (Sunday)", () => {
    expect(receptionSchema.parse({})).toEqual({ nextEarly: null, day: null });
  });
  it("rejects a malformed or missing time", () => {
    expect(receptionSchema.safeParse({ ...form, dayWindowEnabled: "true", opensTime: "6am" }).success).toBe(false);
    expect(receptionSchema.safeParse({ ...form, dayWindowEnabled: "true", closesTime: "" }).success).toBe(false);
    expect(receptionSchema.safeParse({ ...form, earlyOpensTime: "25:00" }).success).toBe(false);
    expect(receptionSchema.safeParse({ ...form, earlyClosesTime: "" }).success).toBe(false);
    expect(receptionSchema.safeParse({ earlyOpensTime: "07:00" }).success).toBe(false);
  });
  it("rejects a switch that is neither true nor false", () => {
    expect(receptionSchema.safeParse({ ...form, dayWindowEnabled: "maybe" }).success).toBe(false);
  });
});

describe("enturnSchema", () => {
  const stop = { destination: " Finca La Esperanza ", weightKg: "4,200.00" };
  const valid = { date: "2026-12-14", neededTime: "07:30", stops: [stop] };

  it("keeps the date, trims the address and reads each weight in kilograms", () => {
    expect(enturnSchema.parse(valid)).toEqual({
      date: "2026-12-14",
      neededTime: "07:30",
      notes: null,
      stops: [{ remissionNumber: null, destination: "Finca La Esperanza", mapsUrl: null, weightKg: 4200, filePath: null, clientLocationId: null, companyPointId: null, puntoId: null }],
    });
  });
  it("refuses a date that is not a calendar day", () => {
    for (const date of ["", "mañana", "14/12/2026", "2026-02-30", "2026-13-01", 3]) {
      expect(enturnSchema.safeParse({ ...valid, date }).success).toBe(false);
    }
  });
  it("takes several stops in order", () => {
    const parsed = enturnSchema.parse({ ...valid, stops: [stop, { ...stop, destination: "Obra", weightKg: "1500" }] });
    expect(parsed.stops.map((s) => [s.destination, s.weightKg])).toEqual([
      ["Finca La Esperanza", 4200],
      ["Obra", 1500],
    ]);
  });
  it("needs at least one stop and at most the ones a route allows", () => {
    expect(enturnSchema.safeParse({ ...valid, stops: [] }).success).toBe(false);
    expect(enturnSchema.safeParse({ ...valid, stops: Array.from({ length: 9 }, () => stop) }).success).toBe(true);
    expect(enturnSchema.safeParse({ ...valid, stops: Array.from({ length: 10 }, () => stop) }).success).toBe(false);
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
    expect(updateTurnSchema.parse({ stops: [] }).neededTime).toBeNull();
    expect(enturnSchema.safeParse({ ...valid, neededTime: "25:00" }).success).toBe(false);
  });
  it("requires the weight of every stop; the address and the remission number are optional here (the command decides)", () => {
    expect(enturnSchema.safeParse({ ...valid, stops: [{ ...stop, weightKg: "" }] }).success).toBe(false);
    expect(enturnSchema.safeParse({ ...valid, stops: [{ ...stop, weightKg: "abc" }] }).success).toBe(false);
    expect(enturnSchema.safeParse({ ...valid, stops: [{ ...stop, weightKg: "0" }] }).success).toBe(false);
    expect(enturnSchema.parse({ ...valid, stops: [{ weightKg: "100", destination: "  " }] }).stops[0].destination).toBeNull();
    expect(enturnSchema.safeParse({ ...valid, stops: [{ ...stop, remissionNumber: "" }] }).success).toBe(true);
  });
  it("normalizes the remission number and refuses one that cannot be", () => {
    expect(enturnSchema.parse({ ...valid, stops: [{ ...stop, remissionNumber: " cem - 320 " }] }).stops[0].remissionNumber).toBe("CEM-320");
    expect(enturnSchema.safeParse({ ...valid, stops: [{ ...stop, remissionNumber: "---" }] }).success).toBe(false);
  });
  it("caps the address", () => {
    expect(enturnSchema.safeParse({ ...valid, stops: [{ ...stop, destination: "x".repeat(501) }] }).success).toBe(false);
    expect(enturnSchema.safeParse({ ...valid, stops: [{ ...stop, destination: "x".repeat(500) }] }).success).toBe(true);
  });
  it("accepts only a file path of the turns, blank meaning none", () => {
    expect(enturnSchema.parse({ ...valid, stops: [{ ...stop, filePath: FILE }] }).stops[0].filePath).toBe(FILE);
    expect(enturnSchema.parse({ ...valid, stops: [{ ...stop, filePath: "" }] }).stops[0].filePath).toBeNull();
    expect(enturnSchema.safeParse({ ...valid, stops: [{ ...stop, filePath: "recibos/2026/11/123e4567-e89b-42d3-a456-426614174000.pdf" }] }).success).toBe(false);
  });
  it("keeps the optional Google Maps link trimmed, blank meaning none", () => {
    expect(enturnSchema.parse({ ...valid, stops: [{ ...stop, mapsUrl: " https://maps.app.goo.gl/AbC " }] }).stops[0].mapsUrl).toBe("https://maps.app.goo.gl/AbC");
    expect(enturnSchema.parse({ ...valid, stops: [{ ...stop, mapsUrl: "" }] }).stops[0].mapsUrl).toBeNull();
    expect(enturnSchema.safeParse({ ...valid, stops: [{ ...stop, mapsUrl: "x".repeat(2001) }] }).success).toBe(false);
  });
  it("takes the finca of the catalog as a positive id, null meaning none", () => {
    expect(enturnSchema.parse({ ...valid, stops: [{ ...stop, clientLocationId: 9 }] }).stops[0].clientLocationId).toBe(9);
    expect(enturnSchema.parse({ ...valid, stops: [{ ...stop, clientLocationId: null }] }).stops[0].clientLocationId).toBeNull();
    expect(enturnSchema.safeParse({ ...valid, stops: [{ ...stop, clientLocationId: 0 }] }).success).toBe(false);
  });
  it("takes the company point as a positive id or the uuid of a public punto, null meaning none", () => {
    const uuid = "11111111-1111-4111-8111-111111111111";
    expect(enturnSchema.parse({ ...valid, stops: [{ ...stop, companyPointId: 4 }] }).stops[0]).toMatchObject({ companyPointId: 4, puntoId: null });
    expect(enturnSchema.parse({ ...valid, stops: [{ ...stop, puntoId: uuid }] }).stops[0]).toMatchObject({ companyPointId: null, puntoId: uuid });
    expect(enturnSchema.parse({ ...valid, stops: [{ ...stop, companyPointId: null, puntoId: null }] }).stops[0]).toMatchObject({ companyPointId: null, puntoId: null });
    expect(enturnSchema.safeParse({ ...valid, stops: [{ ...stop, companyPointId: 0 }] }).success).toBe(false);
    expect(enturnSchema.safeParse({ ...valid, stops: [{ ...stop, puntoId: "not-a-uuid" }] }).success).toBe(false);
  });

  it("has no product field any more", () => {
    expect(enturnSchema.parse({ ...valid, product: "Cemento" })).not.toHaveProperty("product");
  });
});

describe("updateTurnSchema", () => {
  const stop = { id: 4, destination: "Obra", weightKg: "1500" };

  it("takes the hour, the note and every stop with its id (null when new) and whether it is cancelled", () => {
    expect(updateTurnSchema.parse({ neededTime: "14:00", stops: [{ ...stop, remissionNumber: "rm3 7" }, { destination: "Nueva", weightKg: "800", id: null, cancelled: true }] })).toEqual({
      neededTime: "14:00",
      notes: null,
      stops: [
        { id: 4, cancelled: false, remissionNumber: "RM3-7", destination: "Obra", mapsUrl: null, weightKg: 1500, filePath: undefined, clientLocationId: null, companyPointId: null, puntoId: null },
        { id: null, cancelled: true, remissionNumber: null, destination: "Nueva", mapsUrl: null, weightKg: 800, filePath: undefined, clientLocationId: null, companyPointId: null, puntoId: null },
      ],
    });
    expect(updateTurnSchema.parse({ notes: " Portón ", stops: [stop] }).notes).toBe("Portón");
  });
  it("takes an optional date, valid or refused", () => {
    expect(updateTurnSchema.parse({ stops: [stop] })).not.toHaveProperty("date");
    expect(updateTurnSchema.parse({ date: "2026-12-14", stops: [stop] }).date).toBe("2026-12-14");
    expect(updateTurnSchema.safeParse({ date: "2026-02-30", stops: [stop] }).success).toBe(false);
  });
  it("leaves the file out when the form does not send it (keep), and removes or replaces it otherwise", () => {
    const filePath = (extra: object) => updateTurnSchema.parse({ stops: [{ ...stop, ...extra }] }).stops[0].filePath;
    expect(filePath({})).toBeUndefined();
    expect(filePath({ filePath: null })).toBeNull();
    expect(filePath({ filePath: "" })).toBeNull();
    expect(filePath({ filePath: FILE })).toBe(FILE);
    expect(updateTurnSchema.safeParse({ stops: [{ ...stop, filePath: "recibos/2026/11/123e4567-e89b-42d3-a456-426614174000.pdf" }] }).success).toBe(false);
  });
  it("may list only cancelled stops (the request is then cancelled) but not a stop without weight", () => {
    expect(updateTurnSchema.safeParse({ stops: [{ ...stop, cancelled: true }] }).success).toBe(true);
    expect(updateTurnSchema.safeParse({ stops: [{ ...stop, weightKg: "" }] }).success).toBe(false);
    expect(updateTurnSchema.safeParse({ stops: [{ ...stop, id: 0 }] }).success).toBe(false);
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
