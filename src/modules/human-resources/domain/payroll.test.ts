import { describe, expect, it } from "vitest";
import type { IncapacityRecord, LeaveRecord, LicenseRecord, PayrollOverrideRecord, VacationRecord } from "./novelty";
import { buildQuincenas, defaultBaseDays, periodBounds, periodKeyOf, periodKeysOfYear, periodLabel } from "./payroll";

// Colombian public holidays of 2026.
const HOLIDAYS_2026 = new Set([
  "2026-01-01", "2026-01-12", "2026-03-23", "2026-04-02", "2026-04-03", "2026-05-01", "2026-05-18", "2026-06-08", "2026-06-15",
  "2026-06-29", "2026-07-20", "2026-08-07", "2026-08-17", "2026-10-12", "2026-11-02", "2026-11-16", "2026-12-08", "2026-12-25",
]);

const veteran = { hireDate: "2024-01-10", exitDate: null };
const TODAY = "2026-08-20";

const incapacity = (patch: Partial<IncapacityRecord>): IncapacityRecord => ({
  id: "i", employeeId: "e", type: "general", startDate: "2026-08-03", endDate: "2026-08-05", certificatePath: null, notes: null, ...patch,
});
const leave = (patch: Partial<LeaveRecord>): LeaveRecord => ({
  id: "l", employeeId: "e", type: "sin_pago", startDate: "2026-08-12", endDate: "2026-08-12", days: 1, reason: "x", notes: null, ...patch,
});
const license = (patch: Partial<LicenseRecord>): LicenseRecord => ({
  id: "c", employeeId: "e", type: "luto", startDate: "2026-08-10", endDate: "2026-08-12", days: 3, reason: "x", notes: null, ...patch,
});
const vacation = (patch: Partial<VacationRecord>): VacationRecord => ({
  id: "v", employeeId: "e", year: 2026, startDate: "2026-08-10", endDate: "2026-08-21", days: 10, destination: null, notes: null, ...patch,
});
const override = (patch: Partial<PayrollOverrideRecord>): PayrollOverrideRecord => ({
  id: "o", employeeId: "e", periodKey: "2026-08-Q1", baseDays: 8, notes: null, ...patch,
});

const build = (
  parts: {
    employee?: { hireDate: string | null; exitDate: string | null };
    incapacities?: IncapacityRecord[];
    leaves?: LeaveRecord[];
    licenses?: LicenseRecord[];
    vacations?: VacationRecord[];
    overrides?: PayrollOverrideRecord[];
  } = {},
  today = TODAY,
) =>
  buildQuincenas({
    employee: parts.employee ?? veteran,
    incapacities: parts.incapacities ?? [],
    leaves: parts.leaves ?? [],
    licenses: parts.licenses ?? [],
    vacations: parts.vacations ?? [],
    overrides: parts.overrides ?? [],
    year: 2026,
    holidays: HOLIDAYS_2026,
    today,
  });

const row = (rows: ReturnType<typeof build>, key: string) => {
  const found = rows.find((r) => r.periodKey === key);
  if (!found) throw new Error(`no row ${key}`);
  return found;
};

describe("quincena keys", () => {
  it("splits a month at day 15", () => {
    expect(periodKeyOf("2026-08-15")).toBe("2026-08-Q1");
    expect(periodKeyOf("2026-08-16")).toBe("2026-08-Q2");
  });

  it("knows the bounds, including a short February", () => {
    expect(periodBounds("2026-08-Q1")).toEqual({ start: "2026-08-01", end: "2026-08-15" });
    expect(periodBounds("2026-08-Q2")).toEqual({ start: "2026-08-16", end: "2026-08-31" });
    expect(periodBounds("2026-02-Q2")).toEqual({ start: "2026-02-16", end: "2026-02-28" });
    expect(periodBounds("2028-02-Q2")).toEqual({ start: "2028-02-16", end: "2028-02-29" });
  });

  it("labels and lists the periods of a year", () => {
    expect(periodLabel("2026-08-Q2")).toBe("Q2 Ago 2026");
    const keys = periodKeysOfYear(2026);
    expect(keys).toHaveLength(24);
    expect(keys[0]).toBe("2026-01-Q1");
    expect(keys[23]).toBe("2026-12-Q2");
  });
});

describe("defaultBaseDays", () => {
  it("is 15 for a whole period", () => {
    expect(defaultBaseDays(veteran, "2026-08-Q1")).toBe(15);
    expect(defaultBaseDays(veteran, "2026-08-Q2")).toBe(15); // 16 calendar days, normalised to 15
  });

  it("prorates the hire period on a 15-day base", () => {
    // Aug 20..31 = 12 of 16 calendar days -> 11.25 -> 11.3
    expect(defaultBaseDays({ hireDate: "2026-08-20", exitDate: null }, "2026-08-Q2")).toBe(11.3);
    // Feb 20..28 = 9 of 13 -> 10.3846 -> 10.4
    expect(defaultBaseDays({ hireDate: "2026-02-20", exitDate: null }, "2026-02-Q2")).toBe(10.4);
  });

  it("prorates the exit period", () => {
    expect(defaultBaseDays({ hireDate: "2024-01-10", exitDate: "2026-08-10" }, "2026-08-Q1")).toBe(10);
  });

  it("is 0 when the employee was not employed in the period", () => {
    expect(defaultBaseDays({ hireDate: "2026-08-20", exitDate: null }, "2026-08-Q1")).toBe(0);
    expect(defaultBaseDays({ hireDate: "2024-01-10", exitDate: "2026-07-31" }, "2026-08-Q1")).toBe(0);
  });
});

describe("buildQuincenas", () => {
  it("lists the periods up to today, newest last", () => {
    const rows = build();
    expect(rows[0].periodKey).toBe("2026-01-Q1");
    expect(rows[rows.length - 1].periodKey).toBe("2026-08-Q2");
    expect(rows).toHaveLength(16);
  });

  it("skips the periods before the hire date and after the exit date", () => {
    const hired = build({ employee: { hireDate: "2026-07-20", exitDate: null } });
    expect(hired[0].periodKey).toBe("2026-07-Q2");
    const left = build({ employee: { hireDate: "2024-01-10", exitDate: "2026-02-10" } });
    expect(left[left.length - 1].periodKey).toBe("2026-02-Q1");
  });

  it("works all 15 base days when nothing is registered", () => {
    const q = row(build(), "2026-08-Q1");
    expect(q).toMatchObject({ baseDays: 15, baseDaysOverridden: false, leaveDays: 0, incapacityDays: 0, vacationDays: 0, workedDays: 15, label: "Q1 Ago 2026", start: "2026-08-01", end: "2026-08-15" });
  });

  it("deducts incapacity working days", () => {
    const q = row(build({ incapacities: [incapacity({})] }), "2026-08-Q1");
    expect(q.incapacityDays).toBe(3);
    expect(q.workedDays).toBe(12);
  });

  it("counts only the overlap of an incapacity that crosses two periods", () => {
    // Aug 13 (Thu) .. Aug 18 (Tue): 13, 14, 15 in Q1; Aug 17 is a holiday, 16 a Sunday -> 18 in Q2.
    const rows = build({ incapacities: [incapacity({ startDate: "2026-08-13", endDate: "2026-08-18" })] });
    expect(row(rows, "2026-08-Q1").incapacityDays).toBe(3);
    expect(row(rows, "2026-08-Q2").incapacityDays).toBe(1);
  });

  it("deducts an unpaid leave and respects a declared half day", () => {
    expect(row(build({ leaves: [leave({})] }), "2026-08-Q1")).toMatchObject({ leaveDays: 1, workedDays: 14 });
    const half = row(build({ leaves: [leave({ days: 0.5 })] }), "2026-08-Q1");
    expect(half.leaveDays).toBe(0.5);
    expect(half.workedDays).toBe(14.5);
  });

  it("uses the overlap, not the declared days, when a leave is split between periods", () => {
    // Aug 14 (Fri), 15 (Sat) | 16 Sunday, 17 holiday | 18 (Tue): 3 working days declared 3.
    const rows = build({ leaves: [leave({ startDate: "2026-08-14", endDate: "2026-08-18", days: 3 })] });
    expect(row(rows, "2026-08-Q1").leaveDays).toBe(2);
    expect(row(rows, "2026-08-Q2").leaveDays).toBe(1);
  });

  it("counts a leave that discounts vacation as vacation days", () => {
    const q = row(build({ leaves: [leave({ type: "vacaciones", days: 2, startDate: "2026-08-12", endDate: "2026-08-13" })] }), "2026-08-Q1");
    expect(q).toMatchObject({ leaveDays: 0, vacationDays: 2, workedDays: 13 });
  });

  it("deducts the working days of a vacation period in each quincena it touches", () => {
    const rows = build({ vacations: [vacation({})] });
    expect(row(rows, "2026-08-Q1")).toMatchObject({ vacationDays: 6, workedDays: 9 });
    expect(row(rows, "2026-08-Q2")).toMatchObject({ vacationDays: 4, workedDays: 11 });
  });

  it("does not deduct a paid license but deducts an unpaid one", () => {
    const paid = row(build({ licenses: [license({})] }), "2026-08-Q1");
    expect(paid).toMatchObject({ paidLicenseDays: 3, unpaidLicenseDays: 0, workedDays: 15 });
    const unpaid = row(build({ licenses: [license({ type: "no_remunerada" })] }), "2026-08-Q1");
    expect(unpaid).toMatchObject({ paidLicenseDays: 0, unpaidLicenseDays: 3, workedDays: 12 });
  });

  it("takes the base days from an override", () => {
    const q = row(build({ overrides: [override({ baseDays: 8 })], incapacities: [incapacity({})] }), "2026-08-Q1");
    expect(q).toMatchObject({ baseDays: 8, baseDaysOverridden: true, workedDays: 5 });
  });

  it("never goes below zero worked days", () => {
    const q = row(build({ overrides: [override({ baseDays: 2 })], incapacities: [incapacity({})] }), "2026-08-Q1");
    expect(q.workedDays).toBe(0);
  });

  it("keeps the override note", () => {
    const q = row(build({ overrides: [override({ notes: "ajuste" })] }), "2026-08-Q1");
    expect(q.notes).toBe("ajuste");
  });
});
