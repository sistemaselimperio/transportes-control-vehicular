import { describe, expect, it } from "vitest";
import { entitlementSchema, holidayYearSchema, incapacitySchema, leaveSchema, licenseSchema, payrollBaseSchema, vacationSchema } from "./novelty-schemas";

const message = (result: { success: boolean; error?: { issues: Array<{ message: string }> } }) => (result.success ? null : (result.error?.issues[0].message ?? null));

describe("incapacitySchema", () => {
  const valid = { type: "general", startDate: "2026-08-03", endDate: "2026-08-05", notes: " 3 dias " };

  it("trims the notes and keeps the dates", () => {
    expect(incapacitySchema.parse(valid)).toEqual({ type: "general", startDate: "2026-08-03", endDate: "2026-08-05", notes: "3 dias", removeCertificate: false });
  });

  it("turns blank notes into null and reads the remove-certificate checkbox", () => {
    expect(incapacitySchema.parse({ ...valid, notes: "  ", removeCertificate: "on" })).toMatchObject({ notes: null, removeCertificate: true });
  });

  it("refuses an unknown type, a bad date and a reversed range", () => {
    expect(message(incapacitySchema.safeParse({ ...valid, type: "otra" }))).toBeTruthy();
    expect(message(incapacitySchema.safeParse({ ...valid, startDate: "" }))).toContain("fecha");
    expect(message(incapacitySchema.safeParse({ ...valid, endDate: "2026-08-02" }))).toBe("La fecha final no puede ser anterior a la inicial.");
  });
});

describe("leaveSchema", () => {
  const valid = { type: "sin_pago", startDate: "2026-08-12", endDate: "2026-08-12", days: "", reason: "no llegó al trabajo", notes: "" };

  it("treats blank days as the whole range (null)", () => {
    expect(leaveSchema.parse(valid)).toEqual({ type: "sin_pago", startDate: "2026-08-12", endDate: "2026-08-12", days: null, reason: "no llegó al trabajo", notes: null });
  });

  it("accepts half days and decimals with a comma", () => {
    expect(leaveSchema.parse({ ...valid, days: "0.5" }).days).toBe(0.5);
    expect(leaveSchema.parse({ ...valid, days: "1,5" }).days).toBe(1.5);
  });

  it("refuses days that are not a positive multiple of half a day", () => {
    expect(message(leaveSchema.safeParse({ ...valid, days: "0" }))).toContain("días");
    expect(message(leaveSchema.safeParse({ ...valid, days: "-1" }))).toContain("días");
    expect(message(leaveSchema.safeParse({ ...valid, days: "0.3" }))).toContain("días");
    expect(message(leaveSchema.safeParse({ ...valid, days: "abc" }))).toContain("días");
    expect(message(leaveSchema.safeParse({ ...valid, days: "1000" }))).toContain("días");
  });

  it("requires the reason", () => {
    expect(message(leaveSchema.safeParse({ ...valid, reason: "  " }))).toBe("El motivo es obligatorio.");
  });

  it("refuses a reversed range", () => {
    expect(message(leaveSchema.safeParse({ ...valid, endDate: "2026-08-11" }))).toBe("La fecha final no puede ser anterior a la inicial.");
  });
});

describe("licenseSchema", () => {
  const valid = { type: "luto", startDate: "2026-08-09", endDate: "2026-08-13", reason: "muerte de la Mamá", notes: "" };

  it("accepts the five license types", () => {
    for (const type of ["maternidad", "paternidad", "luto", "calamidad", "no_remunerada"]) {
      expect(licenseSchema.safeParse({ ...valid, type }).success).toBe(true);
    }
  });

  it("requires the reason and a valid type", () => {
    expect(message(licenseSchema.safeParse({ ...valid, reason: "" }))).toBe("El motivo es obligatorio.");
    expect(message(licenseSchema.safeParse({ ...valid, type: "x" }))).toBeTruthy();
  });
});

describe("vacationSchema", () => {
  it("reads the dates, texts and the excess confirmation", () => {
    expect(vacationSchema.parse({ startDate: "2026-08-23", endDate: "2026-09-17", destination: "descanso", notes: "", confirmExcess: "on" })).toEqual({
      startDate: "2026-08-23",
      endDate: "2026-09-17",
      destination: "descanso",
      notes: null,
      confirmExcess: true,
    });
  });

  it("does not confirm the excess unless checked", () => {
    expect(vacationSchema.parse({ startDate: "2026-08-23", endDate: "2026-09-17" }).confirmExcess).toBe(false);
  });

  it("refuses a reversed range", () => {
    expect(message(vacationSchema.safeParse({ startDate: "2026-09-17", endDate: "2026-08-23" }))).toBe("La fecha final no puede ser anterior a la inicial.");
  });
});

describe("entitlementSchema", () => {
  it("parses the year and the days", () => {
    expect(entitlementSchema.parse({ year: "2025", days: "13.5" })).toEqual({ year: 2025, days: 13.5 });
  });

  it("treats blank days as 0, as the legacy field did", () => {
    expect(entitlementSchema.parse({ year: "2025", days: "" }).days).toBe(0);
  });

  it("refuses negative days, odd fractions and an out-of-range year", () => {
    expect(message(entitlementSchema.safeParse({ year: "2025", days: "-1" }))).toContain("días");
    expect(message(entitlementSchema.safeParse({ year: "2025", days: "1.3" }))).toContain("días");
    expect(message(entitlementSchema.safeParse({ year: "1999", days: "1" }))).toContain("año");
    expect(message(entitlementSchema.safeParse({ year: "20x5", days: "1" }))).toContain("año");
  });
});

describe("payrollBaseSchema", () => {
  it("parses a quincena key and its base days", () => {
    expect(payrollBaseSchema.parse({ periodKey: "2026-08-Q2", baseDays: "8" })).toEqual({ periodKey: "2026-08-Q2", baseDays: 8 });
  });

  it("means 'restore the automatic value' when the base days are blank", () => {
    expect(payrollBaseSchema.parse({ periodKey: "2026-08-Q2", baseDays: " " }).baseDays).toBeNull();
  });

  it("refuses a bad key and base days out of range", () => {
    expect(message(payrollBaseSchema.safeParse({ periodKey: "2026-13-Q1", baseDays: "8" }))).toContain("quincena");
    expect(message(payrollBaseSchema.safeParse({ periodKey: "2026-08-Q3", baseDays: "8" }))).toContain("quincena");
    expect(message(payrollBaseSchema.safeParse({ periodKey: "2026-08-Q1", baseDays: "-2" }))).toContain("días base");
    expect(message(payrollBaseSchema.safeParse({ periodKey: "2026-08-Q1", baseDays: "32" }))).toContain("días base");
    expect(message(payrollBaseSchema.safeParse({ periodKey: "2026-08-Q1", baseDays: "7.3" }))).toContain("días base");
  });
});

describe("holidayYearSchema", () => {
  it("accepts the years the legacy app accepted (2001 to 2099)", () => {
    expect(holidayYearSchema.parse(2027)).toBe(2027);
    expect(holidayYearSchema.safeParse(2000).success).toBe(false);
    expect(holidayYearSchema.safeParse(2100).success).toBe(false);
    expect(holidayYearSchema.safeParse("2027").success).toBe(false);
  });
});
