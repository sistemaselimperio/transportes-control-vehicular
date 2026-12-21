import { describe, expect, it } from "vitest";
import {
  efkLinkWindow,
  expenseFitsEfk,
  extractPlates,
  matchEfk,
  nitsMatch,
  normalizeEfkNumber,
  type EfkCandidate,
  type EfkHeader,
} from "./efk-matching";

describe("extractPlates", () => {
  it("finds, normalizes, dedupes and keeps the order of the plates", () => {
    expect(extractPlates("SKI-298 BARADA,CALIBRADA LLANTA SDL-959, NEUMATICO JSL-828")).toEqual(["SKI-298", "SDL-959", "JSL-828"]);
    expect(extractPlates("ski298 y sdl 959? no; SKI-298 otra vez")).toEqual(["SKI-298"]);
  });

  it("adds the dash to a plate written without it and uppercases", () => {
    expect(extractPlates("cambio aceite ski298")).toEqual(["SKI-298"]);
  });

  it("tolerates motorcycle plates", () => {
    expect(extractPlates("MOTO ABC-12D repuesto")).toEqual(["ABC-12D"]);
    expect(extractPlates("abc12d")).toEqual(["ABC-12D"]);
  });

  it("does not take a plate out of a longer word or number", () => {
    expect(extractPlates("PAGO COMPARENDO")).toEqual([]);
    expect(extractPlates("REF ABCD1234 Y 1234567")).toEqual([]);
  });

  it("returns an empty list for empty text", () => {
    expect(extractPlates("")).toEqual([]);
  });
});

describe("normalizeEfkNumber", () => {
  it("drops the leading zeros", () => {
    expect(normalizeEfkNumber("0000003659")).toBe("3659");
    expect(normalizeEfkNumber(" 3659 ")).toBe("3659");
  });

  it("keeps a lone zero as zero", () => {
    expect(normalizeEfkNumber("0000")).toBe("0");
  });
});

describe("nitsMatch", () => {
  it("compares digits only", () => {
    expect(nitsMatch("74.439.231", "74439231")).toBe(true);
    expect(nitsMatch("901838598", "901.838.598")).toBe(true);
  });

  it("accepts the expense NIT with exactly one trailing check digit", () => {
    expect(nitsMatch("744392319", "74439231")).toBe(true);
    expect(nitsMatch("901838598-1", "901838598")).toBe(true);
  });

  it("refuses other differences", () => {
    expect(nitsMatch("7443923199", "74439231")).toBe(false);
    expect(nitsMatch("74439231", "744392319")).toBe(false);
    expect(nitsMatch("84439231", "74439231")).toBe(false);
    expect(nitsMatch(null, "74439231")).toBe(false);
    expect(nitsMatch("", "")).toBe(false);
  });
});

describe("expenseFitsEfk", () => {
  const efk = { nit: "74439231", plates: ["SKI-298", "SDL-959"] };

  it("fits the same supplier with one of the plates", () => {
    expect(expenseFitsEfk(efk, { nit: "744392319", vehicleLabel: "SKI 298" })).toBe(true);
  });

  it("does not fit another plate or another supplier", () => {
    expect(expenseFitsEfk(efk, { nit: "74439231", vehicleLabel: "AAA-111" })).toBe(false);
    expect(expenseFitsEfk(efk, { nit: "900000001", vehicleLabel: "SKI-298" })).toBe(false);
  });

  it("fits any vehicle of the supplier when the EFK has no plates", () => {
    expect(expenseFitsEfk({ nit: "74439231", plates: [] }, { nit: "74439231", vehicleLabel: "PLANTA" })).toBe(true);
  });

  it("fits when any extra plate of the expense is one of the EFK plates", () => {
    const shared = { nit: "74439231", vehicleLabel: "AAA-111", extraVehicles: ["SDL-959"] };
    expect(expenseFitsEfk(efk, shared)).toBe(true);
    expect(expenseFitsEfk(efk, { ...shared, extraVehicles: ["BBB-222"] })).toBe(false);
  });
});

const header = (over: Partial<EfkHeader> = {}): EfkHeader => ({
  number: "3659",
  date: "2026-12-19",
  nit: "74439231",
  value: 48_000,
  plates: ["SKI-298", "SDL-959", "JSL-828"],
  annulled: false,
  recordedAt: new Date("2026-12-21T11:18:57-05:00"),
  ...over,
});

let nextId = 1;
const expense = (over: Partial<EfkCandidate> = {}): EfkCandidate => ({
  id: nextId++,
  nit: "74439231",
  value: 16_000,
  vehicleLabel: "SKI-298",
  efk: null,
  createdAt: new Date("2026-12-18T10:00:00-05:00"),
  ...over,
});

describe("efkLinkWindow", () => {
  it("runs from 15 days before the EFK date (Bogotá) to its recording time", () => {
    const { from, to } = efkLinkWindow(header());
    expect(from.toISOString()).toBe("2026-12-04T05:00:00.000Z");
    expect(to.toISOString()).toBe("2026-12-21T16:18:57.000Z");
  });

  it("ends at the end of the EFK date when it has no recording time", () => {
    const { to } = efkLinkWindow(header({ recordedAt: null }));
    expect(to.toISOString()).toBe("2026-12-20T04:59:59.999Z");
  });
});

describe("matchEfk", () => {
  it("links the only expense of a single plate with the exact value", () => {
    const e = expense({ value: 48_000, vehicleLabel: "SKI-298" });
    expect(matchEfk(header({ plates: ["SKI-298"] }), [e])).toEqual({ kind: "linked", expenseIds: [e.id] });
  });

  it("links the one expense that lists every plate of the EFK (EFK 3659, 73.000)", () => {
    const detail = "SKI-298 BARADA,CALIBRADA LLANTA SDL-959, NEUMATICO JSL-828";
    const e = expense({ value: 73_000, vehicleLabel: "SKI-298", extraVehicles: ["SDL-959", "JSL-828"] });
    expect(matchEfk(header({ value: 73_000, plates: extractPlates(detail) }), [e])).toEqual({ kind: "linked", expenseIds: [e.id] });
  });

  it("matches an expense through an extra plate even when its primary plate is not in the EFK", () => {
    const e = expense({ value: 48_000, vehicleLabel: "AAA-111", extraVehicles: ["SDL-959"] });
    expect(matchEfk(header(), [e])).toEqual({ kind: "linked", expenseIds: [e.id] });
  });

  it("links the three expenses, one per plate, that add up to the EFK value (EFK 3659)", () => {
    const a = expense({ value: 16_000, vehicleLabel: "SKI-298" });
    const b = expense({ value: 20_000, vehicleLabel: "SDL-959" });
    const c = expense({ value: 12_000, vehicleLabel: "JSL-828" });
    const result = matchEfk(header(), [a, b, c]);
    expect(result.kind).toBe("linked");
    if (result.kind === "linked") expect([...result.expenseIds].sort()).toEqual([a.id, b.id, c.id].sort());
  });

  it("ignores expenses of other plates and other suppliers", () => {
    const a = expense({ value: 48_000, vehicleLabel: "SKI-298" });
    const otherPlate = expense({ value: 48_000, vehicleLabel: "AAA-111" });
    const otherNit = expense({ value: 48_000, vehicleLabel: "SKI-298", nit: "900000001" });
    expect(matchEfk(header(), [otherPlate, otherNit, a])).toEqual({ kind: "linked", expenseIds: [a.id] });
  });

  it("reads the plate out of a label written without the dash", () => {
    const a = expense({ value: 48_000, vehicleLabel: "ski 298" });
    expect(matchEfk(header({ plates: ["SKI-298"] }), [a])).toEqual({ kind: "linked", expenseIds: [a.id] });
  });

  it("sends to review when two different sets add up to the value", () => {
    const a = expense({ value: 24_000, vehicleLabel: "SKI-298" });
    const b = expense({ value: 24_000, vehicleLabel: "SKI-298" });
    const result = matchEfk(header({ plates: ["SKI-298"] }), [a, b, expense({ value: 48_000, vehicleLabel: "SKI-298" })]);
    expect(result).toEqual({ kind: "review", reason: "ambiguous" });
  });

  it("sends to review when two expenses of the same value could be the one", () => {
    const a = expense({ value: 48_000, vehicleLabel: "SKI-298" });
    const b = expense({ value: 48_000, vehicleLabel: "SKI-298" });
    expect(matchEfk(header({ plates: ["SKI-298"] }), [a, b])).toEqual({ kind: "review", reason: "ambiguous" });
  });

  it("sends to review when nothing adds up to the value", () => {
    const a = expense({ value: 10_000 });
    expect(matchEfk(header({ plates: ["SKI-298"] }), [a])).toEqual({ kind: "review", reason: "no-exact-sum" });
  });

  it("sends to review when there are no candidates", () => {
    expect(matchEfk(header(), [])).toEqual({ kind: "review", reason: "no-candidates" });
  });

  it("never links an annulled EFK", () => {
    const a = expense({ value: 48_000 });
    expect(matchEfk(header({ annulled: true, plates: ["SKI-298"] }), [a])).toEqual({ kind: "review", reason: "annulled" });
  });

  it("links the only expense with the exact value when the EFK has no plates", () => {
    const e = expense({ value: 237_414, vehicleLabel: "PLANTA", nit: "901838598" });
    const other = expense({ value: 100_000, nit: "901838598" });
    const result = matchEfk(header({ number: "3642", nit: "901838598", value: 237_414, plates: [] }), [other, e]);
    expect(result).toEqual({ kind: "linked", expenseIds: [e.id] });
  });

  it("sends to review two equal expenses when the EFK has no plates", () => {
    const a = expense({ value: 237_414, nit: "901838598" });
    const b = expense({ value: 237_414, nit: "901838598" });
    expect(matchEfk(header({ nit: "901838598", value: 237_414, plates: [] }), [a, b])).toEqual({ kind: "review", reason: "ambiguous" });
  });

  it("does not add expenses up when the EFK has no plates", () => {
    const a = expense({ value: 100_000, nit: "901838598" });
    const b = expense({ value: 137_414, nit: "901838598" });
    expect(matchEfk(header({ nit: "901838598", value: 237_414, plates: [] }), [a, b])).toEqual({ kind: "review", reason: "no-exact-sum" });
  });

  it("matches an expense whose NIT carries the check digit", () => {
    const a = expense({ nit: "744392319", value: 48_000 });
    expect(matchEfk(header({ plates: ["SKI-298"] }), [a])).toEqual({ kind: "linked", expenseIds: [a.id] });
  });

  it("never matches an expense without value", () => {
    const a = expense({ value: null });
    expect(matchEfk(header({ plates: [] }), [a])).toEqual({ kind: "review", reason: "no-candidates" });
  });

  it("leaves out expenses that already have an EFK", () => {
    const taken = expense({ value: 48_000, efk: "3000" });
    const blank = expense({ value: 48_000, efk: "  " });
    expect(matchEfk(header({ plates: ["SKI-298"] }), [taken, blank])).toEqual({ kind: "linked", expenseIds: [blank.id] });
    expect(matchEfk(header({ plates: ["SKI-298"] }), [taken])).toEqual({ kind: "review", reason: "no-candidates" });
  });

  describe("date window", () => {
    const efk = header({ plates: [] });

    it("includes an expense created exactly 15 days before the EFK date and excludes one a millisecond earlier", () => {
      const edge = expense({ value: 48_000, createdAt: new Date("2026-12-04T00:00:00-05:00") });
      const before = expense({ value: 48_000, createdAt: new Date("2026-12-03T23:59:59.999-05:00") });
      expect(matchEfk(efk, [edge])).toEqual({ kind: "linked", expenseIds: [edge.id] });
      expect(matchEfk(efk, [before])).toEqual({ kind: "review", reason: "no-candidates" });
    });

    it("includes an expense created at the recording time and excludes one created after it", () => {
      const at = expense({ value: 48_000, createdAt: new Date("2026-12-21T11:18:57-05:00") });
      const after = expense({ value: 48_000, createdAt: new Date("2026-12-21T11:18:58-05:00") });
      expect(matchEfk(efk, [at])).toEqual({ kind: "linked", expenseIds: [at.id] });
      expect(matchEfk(efk, [after])).toEqual({ kind: "review", reason: "no-candidates" });
    });

    it("ends at the end of the EFK date when there is no recording time", () => {
      const open = header({ plates: [], recordedAt: null });
      const late = expense({ value: 48_000, createdAt: new Date("2026-12-19T23:59:59-05:00") });
      const next = expense({ value: 48_000, createdAt: new Date("2026-12-20T00:00:01-05:00") });
      expect(matchEfk(open, [late])).toEqual({ kind: "linked", expenseIds: [late.id] });
      expect(matchEfk(open, [next])).toEqual({ kind: "review", reason: "no-candidates" });
    });
  });

  it("sends to review instead of searching a long list of candidates", () => {
    const many = Array.from({ length: 13 }, () => expense({ value: 1_000 }));
    expect(matchEfk(header({ value: 13_000 }), many)).toEqual({ kind: "review", reason: "too-many-candidates" });
  });

  it("still searches a list at the cap", () => {
    // Powers of two: every subset has its own sum, so the wanted one is unique.
    const twelve = Array.from({ length: 12 }, (_, i) => expense({ value: 1_000 * 2 ** i, vehicleLabel: "SKI-298" }));
    const wanted = twelve[0].value! + twelve[11].value!;
    const result = matchEfk(header({ plates: ["SKI-298"], value: wanted }), twelve);
    expect(result).toEqual({ kind: "linked", expenseIds: [twelve[0].id, twelve[11].id] });
  });
});
