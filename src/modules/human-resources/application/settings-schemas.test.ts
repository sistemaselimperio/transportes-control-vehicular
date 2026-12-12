import { describe, expect, it } from "vitest";
import { companySchema, localHolidaySchema } from "./settings-schemas";

describe("companySchema", () => {
  it("trims the name and normalizes the NIT", () => {
    expect(companySchema.parse({ name: "  Mi Empresa SAS ", nit: " 901.661.832-5 " })).toEqual({ name: "Mi Empresa SAS", nit: "901.661.832-5" });
  });

  it("allows a blank NIT, stored as null", () => {
    expect(companySchema.parse({ name: "X Y", nit: "" }).nit).toBeNull();
    expect(companySchema.parse({ name: "X Y" }).nit).toBeNull();
  });

  it("requires a name", () => {
    expect(companySchema.safeParse({ name: "  ", nit: "" }).success).toBe(false);
  });

  it("refuses an NIT with letters or too few digits", () => {
    expect(companySchema.safeParse({ name: "X Y", nit: "ABC" }).success).toBe(false);
    expect(companySchema.safeParse({ name: "X Y", nit: "12" }).success).toBe(false);
  });

  it("limits the name length", () => {
    expect(companySchema.safeParse({ name: "a".repeat(121), nit: "" }).success).toBe(false);
  });
});

describe("localHolidaySchema", () => {
  it("parses a date and a name", () => {
    expect(localHolidaySchema.parse({ date: "2026-12-30", name: " Fiestas " })).toEqual({ date: "2026-12-30", name: "Fiestas" });
  });

  it("requires both, with a real date", () => {
    expect(localHolidaySchema.safeParse({ date: "", name: "X" }).success).toBe(false);
    expect(localHolidaySchema.safeParse({ date: "2026-02-31", name: "X" }).success).toBe(false);
    expect(localHolidaySchema.safeParse({ date: "2026-12-30", name: " " }).success).toBe(false);
  });
});
