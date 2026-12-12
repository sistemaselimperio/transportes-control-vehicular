import { describe, expect, it } from "vitest";
import type { EntitlementRecord, LeaveRecord, VacationRecord } from "./novelty";
import { buildVacationSummary, entitlementForYear, recalcEntitlement, validateVacationLeave, vacationYearRange } from "./vacation";

const HOLIDAYS_2025 = [
  "2025-01-01", "2025-01-06", "2025-03-24", "2025-04-17", "2025-04-18", "2025-05-01", "2025-06-02", "2025-06-23", "2025-06-30",
  "2025-07-20", "2025-08-07", "2025-08-18", "2025-10-13", "2025-11-03", "2025-11-17", "2025-12-08", "2025-12-25",
];
const HOLIDAYS_2026 = [
  "2026-01-01", "2026-01-12", "2026-03-23", "2026-04-02", "2026-04-03", "2026-05-01", "2026-05-18", "2026-06-08", "2026-06-15",
  "2026-06-29", "2026-07-20", "2026-08-07", "2026-08-17", "2026-10-12", "2026-11-02", "2026-11-16", "2026-12-08", "2026-12-25",
];
const HOLIDAYS = new Set([...HOLIDAYS_2025, ...HOLIDAYS_2026]);

const TODAY = "2026-12-12";
const veteran = { hireDate: "2024-01-10", exitDate: null };

const leave = (patch: Partial<LeaveRecord>): LeaveRecord => ({
  id: "l", employeeId: "e", type: "vacaciones", startDate: "2026-08-12", endDate: "2026-08-13", days: 2, reason: "x", notes: null, ...patch,
});
const vacation = (patch: Partial<VacationRecord>): VacationRecord => ({
  id: "v", employeeId: "e", year: 2026, startDate: "2026-08-10", endDate: "2026-08-14", days: 5, destination: null, notes: null, ...patch,
});
const entitlement = (year: number, entitledDays: number): EntitlementRecord => ({ id: `n${year}`, employeeId: "e", year, entitledDays });

describe("vacationYearRange", () => {
  it("runs from 1 January to today in the current year", () => {
    expect(vacationYearRange(veteran, 2026, TODAY)).toEqual({ from: "2026-01-01", to: "2026-12-12" });
  });

  it("covers the whole of a past year", () => {
    expect(vacationYearRange(veteran, 2025, TODAY)).toEqual({ from: "2025-01-01", to: "2025-12-31" });
  });

  it("starts at the hire date in the hire year and stops at the exit date", () => {
    expect(vacationYearRange({ hireDate: "2026-03-02", exitDate: null }, 2026, TODAY)).toEqual({ from: "2026-03-02", to: "2026-12-12" });
    expect(vacationYearRange({ hireDate: "2024-01-10", exitDate: "2026-06-30" }, 2026, TODAY)).toEqual({ from: "2026-01-01", to: "2026-06-30" });
  });

  it("is null before the hire, after the exit and in the future", () => {
    expect(vacationYearRange(veteran, 2023, TODAY)).toBeNull();
    expect(vacationYearRange({ hireDate: "2024-01-10", exitDate: "2025-06-30" }, 2026, TODAY)).toBeNull();
    expect(vacationYearRange(veteran, 2027, TODAY)).toBeNull();
  });
});

describe("entitlementForYear", () => {
  // Pending review with HR: the legacy formula is (net working days x 15) / 360, which gives about
  // 12.5 days a year instead of the usual 15 calendar days. It is ported as it was on purpose.
  it("is ceil(round(working days x 15 / 360, 2)): a whole year of 297 working days gives 13", () => {
    const r = entitlementForYear(veteran, [], 2025, TODAY, HOLIDAYS);
    expect(r).toMatchObject({ workingDays: 297, raw: 12.38, entitled: 13, from: "2025-01-01", to: "2025-12-31", discounts: 0 });
  });

  it("accrues the current year up to today", () => {
    const r = entitlementForYear(veteran, [], 2026, TODAY, HOLIDAYS);
    expect(r).toMatchObject({ workingDays: 280, raw: 11.67, entitled: 12 });
  });

  it("prorates the hire year", () => {
    const r = entitlementForYear({ hireDate: "2026-03-02", exitDate: null }, [], 2026, TODAY, HOLIDAYS);
    expect(r).toMatchObject({ workingDays: 231, raw: 9.63, entitled: 10 });
  });

  it("subtracts the leaves that discount vacation, of that year only", () => {
    const r = entitlementForYear(veteran, [leave({}), leave({ startDate: "2025-12-29", endDate: "2025-12-30", days: 2 })], 2026, TODAY, HOLIDAYS);
    expect(r).toMatchObject({ discounts: 2, workingDays: 278, raw: 11.58, entitled: 12 });
  });

  it("ignores unpaid leaves", () => {
    const r = entitlementForYear(veteran, [leave({ type: "sin_pago" })], 2026, TODAY, HOLIDAYS);
    expect(r?.discounts).toBe(0);
  });

  it("is null when the employee had no contract in the year", () => {
    expect(entitlementForYear(veteran, [], 2023, TODAY, HOLIDAYS)).toBeNull();
  });
});

describe("buildVacationSummary", () => {
  const summary = (parts: { entitlements?: EntitlementRecord[]; leaves?: LeaveRecord[]; vacations?: VacationRecord[]; employee?: { hireDate: string | null; exitDate: string | null } } = {}) =>
    buildVacationSummary({
      employee: parts.employee ?? veteran,
      entitlements: parts.entitlements ?? [],
      leaves: parts.leaves ?? [],
      vacations: parts.vacations ?? [],
      today: TODAY,
      holidays: HOLIDAYS,
    });

  it("lists every year from the hire, accumulating the balance (carry-over)", () => {
    const s = summary({
      entitlements: [entitlement(2024, 13), entitlement(2025, 15)],
      vacations: [vacation({ year: 2025, days: 10, startDate: "2025-03-03", endDate: "2025-03-14" }), vacation({})],
    });
    expect(s.rows.map((r) => [r.year, r.entitled, r.used, r.availableYear, r.balance])).toEqual([
      [2024, 13, 0, 13, 13],
      [2025, 15, 10, 5, 18],
      [2026, 12, 5, 7, 25],
    ]);
    expect(s).toMatchObject({ totalEntitled: 40, totalUsed: 15, available: 25, owed: 0 });
  });

  it("uses the stored entitlement of a past year, and computes it when none is stored", () => {
    const stored = summary({ entitlements: [entitlement(2025, 20)] });
    expect(stored.rows.find((r) => r.year === 2025)?.entitled).toBe(20);
    const computed = summary();
    expect(computed.rows.find((r) => r.year === 2025)?.entitled).toBe(13);
  });

  it("always computes the current year, whatever is stored", () => {
    const s = summary({ entitlements: [entitlement(2026, 99)] });
    const current = s.rows.find((r) => r.year === 2026);
    expect(current).toMatchObject({ entitled: 12, isCurrent: true });
  });

  it("reports the days taken above the entitlement as owed, and keeps the negative balance", () => {
    const s = summary({
      entitlements: [entitlement(2024, 0), entitlement(2025, 0)],
      vacations: [vacation({ days: 15, startDate: "2026-08-03", endDate: "2026-08-22" })],
    });
    expect(s.rows.find((r) => r.year === 2026)).toMatchObject({ availableYear: -3, balance: -3 });
    expect(s.owed).toBe(3);
    expect(s.available).toBe(-3);
  });

  it("does not subtract leaves that discount vacation from the balance (they only reduce the accrual)", () => {
    const s = summary({ entitlements: [entitlement(2024, 0), entitlement(2025, 0)], leaves: [leave({})] });
    const current = s.rows.find((r) => r.year === 2026);
    expect(current).toMatchObject({ entitled: 12, used: 0, usedLeaves: 2 });
  });

  it("includes the years of stored entitlements and vacations even outside the employment span", () => {
    const s = summary({ employee: { hireDate: "2026-03-02", exitDate: null }, entitlements: [entitlement(2023, 4)] });
    expect(s.rows.map((r) => r.year)).toEqual([2023, 2026]);
  });

  it("falls back to the start year of a vacation without year", () => {
    const s = summary({ entitlements: [entitlement(2024, 0), entitlement(2025, 0)], vacations: [vacation({ year: 0, startDate: "2025-05-05", endDate: "2025-05-06", days: 2 })] });
    expect(s.rows.find((r) => r.year === 2025)?.used).toBe(2);
  });
});

describe("recalcEntitlement", () => {
  const recalc = (employee: { hireDate: string | null; exitDate: string | null }, year = 2026) =>
    recalcEntitlement({ employee, leaves: [], year, today: TODAY, holidays: HOLIDAYS });

  it("returns the calculation of the year", () => {
    expect(recalc(veteran)).toMatchObject({ entitled: 12, workedDays: 280, discounts: 0, from: "2026-01-01", to: "2026-12-12" });
  });

  it("explains why it cannot", () => {
    expect(recalc({ hireDate: null, exitDate: null }).error).toBe("El empleado no tiene fecha de ingreso registrada.");
    expect(recalc({ hireDate: "2027-01-05", exitDate: null }).error).toBe("La fecha de ingreso no puede ser futura.");
    expect(recalc({ hireDate: "2024-01-10", exitDate: "2025-06-30" }).error).toBe("El empleado no tenía contrato vigente en 2026.");
  });
});

describe("validateVacationLeave", () => {
  it("blocks a duration of zero", () => {
    expect(validateVacationLeave(0, 10)).toEqual({ blocked: true, message: "La duración debe ser mayor a 0 días.", level: "error" });
  });

  it("blocks more days than available", () => {
    expect(validateVacationLeave(5, 3)).toEqual({ blocked: true, message: "Bloqueado: solo hay 3 días disponibles y se intentan descontar 5.", level: "error" });
  });

  it("blocks more than 7 days", () => {
    expect(validateVacationLeave(8, 20)).toEqual({ blocked: true, message: "Bloqueado: el máximo legal de permiso con descuento de vacaciones es 7 días.", level: "error" });
  });

  it("warns, without blocking, when fewer than 7 days would remain", () => {
    const r = validateVacationLeave(5, 10);
    expect(r.blocked).toBe(false);
    expect(r.level).toBe("warning");
    expect(r.message).toBe("Atención: quedarían 5 días, menos de los 7 días que deben reservarse. El empleado debería solicitar pago.");
  });

  it("accepts a leave that leaves the reserve intact", () => {
    expect(validateVacationLeave(3, 12)).toEqual({ blocked: false, message: null, level: null });
  });

  it("accepts a half day", () => {
    expect(validateVacationLeave(0.5, 20)).toEqual({ blocked: false, message: null, level: null });
  });

  it("checks the available balance before the 7-day maximum", () => {
    expect(validateVacationLeave(9, 8).message).toContain("solo hay 8 días disponibles");
  });
});
