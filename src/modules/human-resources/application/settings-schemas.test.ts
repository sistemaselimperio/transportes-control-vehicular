import { describe, expect, it } from "vitest";
import { companySchema, localHolidaySchema } from "./settings-schemas";

describe("companySchema", () => {
  it("trims the name and normalizes the NIT", () => {
    expect(companySchema.parse({ name: "  Mi Empresa SAS ", nit: " 901.661.832-5 " })).toMatchObject({ name: "Mi Empresa SAS", nit: "901.661.832-5" });
  });

  it("trims the employer data", () => {
    const parsed = companySchema.parse({ name: "X Y", nit: "", legalRepresentative: "  ANA RUIZ ", address: " CRA. 5 Nº 6-07 ", city: " Tunja " });
    expect(parsed).toEqual({ name: "X Y", nit: null, legalRepresentative: "ANA RUIZ", address: "CRA. 5 Nº 6-07", city: "Tunja" });
  });

  it("stores a blank or missing employer field as null", () => {
    expect(companySchema.parse({ name: "X Y", legalRepresentative: "  ", address: "", city: "" })).toMatchObject({ legalRepresentative: null, address: null, city: null });
    expect(companySchema.parse({ name: "X Y" })).toMatchObject({ legalRepresentative: null, address: null, city: null });
  });

  it("limits each employer field to 200 characters", () => {
    for (const key of ["legalRepresentative", "address", "city"] as const) {
      expect(companySchema.safeParse({ name: "X Y", [key]: "a".repeat(200) }).success).toBe(true);
      expect(companySchema.safeParse({ name: "X Y", [key]: "a".repeat(201) }).success).toBe(false);
    }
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
